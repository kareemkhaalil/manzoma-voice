import type { WebSocket } from 'ws';
import { AgentCore, type AgentEvents } from '../agent/agent';
import type { LlmProvider } from '../agent/llm/types';
import { config } from '../config';
import type { Db } from '../data/db';
import { bumpTurns, endCall, recordCall } from '../data/repo';
import { parseInbound, type InboundMessage, type OutboundMessage } from './protocol';

const SILENCE_NAG_MS = 12_000;
const SILENCE_HANGUP_MS = 12_000;

/**
 * One phone call.
 *
 * Conversation Relay gives us text in and expects text out; everything about
 * audio, turn-taking and barge-in is Twilio's job. This class owns the parts
 * that are ours: keeping one agent per call, cancelling a reply the moment the
 * caller talks over it, and not leaving a silent caller on the line.
 */
export class RelaySession {
  private agent: AgentCore | undefined;
  private callSid = 'unknown';
  private from = '';
  private turns = 0;
  private outcome = 'ended';

  private controller: AbortController | undefined;
  private speaking = false;
  private nagTimer: NodeJS.Timeout | undefined;
  private hangupTimer: NodeJS.Timeout | undefined;
  private closed = false;

  /** Coalesces LLM tokens into word-sized chunks so TTS prosody stays natural. */
  private buffer = '';
  private turnId = 0;

  constructor(
    private readonly ws: WebSocket,
    private readonly db: Db,
    private readonly llm: LlmProvider
  ) {}

  handleRaw(raw: string): void {
    const msg = parseInbound(raw);
    if (!msg) return;

    switch (msg.type) {
      case 'setup':
        this.onSetup(msg);
        break;
      case 'prompt':
        if (msg.last) void this.onFinalPrompt(msg.voicePrompt);
        break;
      case 'interrupt':
        this.onInterrupt(msg.utteranceUntilInterrupt);
        break;
      case 'dtmf':
        this.onDtmf(msg.digit);
        break;
      case 'error':
        console.error(`[relay] error from Twilio: ${msg.description}`);
        break;
      case 'info':
        // config-updated tells us which provider the call actually landed on —
        // the fastest way to see whether Arabic STT/TTS really came up.
        console.log(`[relay] info ${msg.name}: ${JSON.stringify(msg.value)}`);
        break;
      default:
        break;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimers();
    this.controller?.abort();
    endCall(this.db, this.callSid, this.turns, this.outcome);
    console.log(`[call ${this.callSid}] ended after ${this.turns} turn(s): ${this.outcome}`);
  }

  // -------------------------------------------------------------------------

  private onSetup(msg: Extract<InboundMessage, { type: 'setup' }>): void {
    this.callSid = msg.callSid;
    this.from = msg.from;
    recordCall(this.db, msg.callSid, msg.from);

    this.agent = new AgentCore(this.llm, this.db, msg.callSid);
    this.agent.seedGreeting(config.welcomeGreeting);

    console.log(`[call ${msg.callSid}] from ${msg.from} (${msg.callType}, ${msg.direction})`);
    this.armSilenceTimer();
  }

  private async onFinalPrompt(text: string): Promise<void> {
    const spoken = text.trim();
    if (!spoken || !this.agent) return;

    this.clearTimers();
    this.turns++;
    bumpTurns(this.db, this.callSid);

    const myTurn = ++this.turnId;
    this.controller?.abort();
    this.controller = new AbortController();
    this.speaking = true;

    console.log(`[call ${this.callSid}] caller: ${spoken}`);

    const events: AgentEvents = {
      onToken: (token) => {
        // A newer turn (or an interrupt) means this token is stale.
        if (myTurn !== this.turnId) return;
        this.pushToken(token);
      },
      onToolCall: (name, args, result) => {
        const brief = typeof result === 'object' && result !== null ? Object.keys(result as object).slice(0, 6).join(',') : '';
        console.log(`[call ${this.callSid}] tool ${name}(${JSON.stringify(args)}) -> {${brief}}`);
      },
      onHandoff: (reason) => {
        this.outcome = 'handoff';
        console.log(`[call ${this.callSid}] handoff: ${reason}`);
      },
    };

    try {
      const outcome = await this.agent.handleTurn(spoken, events, this.controller.signal);
      if (myTurn === this.turnId) {
        this.finishTurn(outcome.spoken);
        if (outcome.handoff) {
          this.send({ type: 'end', handoffData: JSON.stringify({ reason: outcome.handoff.reason }) });
        } else {
          this.armSilenceTimer();
        }
      }
    } catch (err) {
      if (this.controller.signal.aborted) return;
      console.error(`[call ${this.callSid}] agent failed:`, err);
      this.outcome = 'error';
      if (myTurn === this.turnId) {
        this.flushBuffer(true);
        this.say('معلش، حصلت مشكلة عندي. ممكن تعيد اللي قلته؟');
        this.armSilenceTimer();
      }
    } finally {
      this.speaking = false;
    }
  }

  private onInterrupt(utterance: string | undefined): void {
    if (!this.speaking) return;
    // Stop generating and stop talking. The caller has the floor.
    this.turnId++;
    this.controller?.abort();
    this.speaking = false;
    this.buffer = '';
    if (utterance) console.log(`[call ${this.callSid}] interrupted after: ${utterance}`);
  }

  private onDtmf(digit: string): void {
    if (digit !== '0') return;
    // "Press 0 for a person" is the cheapest good idea in phone menus.
    this.outcome = 'handoff';
    this.turnId++;
    this.controller?.abort();
    this.buffer = '';
    this.say('هحولك لحد من الفريق دلوقتي. ثانية واحدة.');
    this.send({ type: 'end', handoffData: JSON.stringify({ reason: 'caller pressed 0' }) });
  }

  // -------------------------------------------------------------------------

  private pushToken(token: string): void {
    this.buffer += token;
    // Send on a word boundary so the TTS engine gets whole words.
    if (/[\s،.؟!?]$/.test(this.buffer) || this.buffer.length > 80) this.flushBuffer(false);
  }

  private flushBuffer(last: boolean): void {
    const chunk = this.buffer;
    if (!chunk) {
      if (last) this.send({ type: 'text', token: ' ', last: true });
      return;
    }
    this.buffer = '';
    this.send({ type: 'text', token: chunk, last });
  }

  private finishTurn(spoken: string): void {
    if (spoken.trim().length === 0) {
      // Tool-only turn that produced no words: say something rather than nothing.
      this.send({ type: 'text', token: 'تمام.', last: true });
      return;
    }
    this.flushBuffer(true);
  }

  private say(text: string): void {
    this.send({ type: 'text', token: text, last: true });
  }

  private send(msg: OutboundMessage): void {
    if (this.ws.readyState !== this.ws.OPEN) return;
    this.ws.send(JSON.stringify(msg));
  }

  // -------------------------------------------------------------------------

  private armSilenceTimer(): void {
    this.clearTimers();
    this.nagTimer = setTimeout(() => {
      this.say('انت معايا؟');
      this.hangupTimer = setTimeout(() => {
        this.outcome = 'caller_silent';
        this.send({ type: 'end' });
      }, SILENCE_HANGUP_MS);
    }, SILENCE_NAG_MS);
  }

  private clearTimers(): void {
    if (this.nagTimer) clearTimeout(this.nagTimer);
    if (this.hangupTimer) clearTimeout(this.hangupTimer);
    this.nagTimer = undefined;
    this.hangupTimer = undefined;
  }
}
