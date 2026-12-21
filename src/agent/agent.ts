import type { Db } from '../data/db';
import { config } from '../config';
import { buildSystemPrompt } from './prompt';
import type { LlmProvider, Message, ToolCall } from './llm/types';
import { TOOL_SPECS, runTool, type ToolContext } from '../tools';

export interface AgentEvents {
  /** Assistant text as it is produced. Send straight to TTS. */
  onToken?: (token: string) => void;
  onToolCall?: (name: string, args: Record<string, unknown>, result: unknown) => void;
  onHandoff?: (reason: string) => void;
  onError?: (err: Error) => void;
}

export interface TurnOutcome {
  /** Everything the caller should have heard this turn, joined. */
  spoken: string;
  toolCalls: Array<{ name: string; args: Record<string, unknown> }>;
  handoff?: { reason: string };
}

/**
 * The agent brain, with no idea that Twilio exists.
 *
 * The Conversation Relay transport feeds it caller text and reads tokens back.
 * The same class is what `npm run simulate` drives, which is how you can build
 * and test the whole thing without spending a single Twilio minute.
 */
export class AgentCore {
  private messages: Message[];
  private readonly ctx: ToolContext;

  constructor(
    private readonly llm: LlmProvider,
    db: Db,
    callSid: string,
    private readonly maxToolRounds: number = config.maxToolRounds
  ) {
    this.ctx = { db, callSid };
    this.messages = [{ role: 'system', content: buildSystemPrompt() }];
  }

  /** Record what Twilio's welcomeGreeting already said, so the model knows. */
  seedGreeting(greeting: string): void {
    if (!greeting.trim()) return;
    this.messages.push({ role: 'assistant', content: greeting });
  }

  get handoff(): { reason: string } | undefined {
    return this.ctx.handoff;
  }

  get transcript(): Message[] {
    return this.messages;
  }

  async handleTurn(userText: string, events: AgentEvents, signal?: AbortSignal): Promise<TurnOutcome> {
    const text = userText.trim();
    if (!text) return { spoken: '', toolCalls: [] };

    this.messages.push({ role: 'user', content: text });
    this.trimHistory();

    let spoken = '';
    const usedTools: Array<{ name: string; args: Record<string, unknown> }> = [];

    for (let round = 0; round <= this.maxToolRounds; round++) {
      if (signal?.aborted) break;

      let streamedThisRound = false;
      const result = await this.llm.runTurn({
        messages: this.messages,
        tools: TOOL_SPECS,
        signal,
        onToken: (token) => {
          streamedThisRound = true;
          spoken += token;
          events.onToken?.(token);
        },
      });

      // Not every provider streams (Gemini here does not, and a mock may not).
      // If nothing came through onToken, speak the finished text now, so the
      // caller hears the reply instead of silence.
      if (!streamedThisRound && result.text) {
        spoken += result.text;
        events.onToken?.(result.text);
      }

      if (result.text || result.toolCalls.length > 0) {
        this.messages.push({
          role: 'assistant',
          content: result.text,
          toolCalls: result.toolCalls.length > 0 ? result.toolCalls : undefined,
        });
      }

      if (result.toolCalls.length === 0) break;

      for (const call of result.toolCalls) {
        const toolResult = this.executeTool(call, events);
        usedTools.push({ name: call.name, args: call.args });
        this.messages.push({
          role: 'tool',
          toolCallId: call.id,
          toolName: call.name,
          content: JSON.stringify(toolResult),
        });
      }

      if (this.ctx.handoff) {
        events.onHandoff?.(this.ctx.handoff.reason);
        break;
      }

      if (round === this.maxToolRounds) {
        // Ran out of rounds: say something honest rather than looping forever.
        const apology = 'معلش، خليني أتأكد من حاجة وأرجعلك.';
        spoken += apology;
        events.onToken?.(apology);
      }
    }

    return { spoken, toolCalls: usedTools, handoff: this.ctx.handoff };
  }

  private executeTool(call: ToolCall, events: AgentEvents): unknown {
    try {
      const result = runTool(call.name, call.args, this.ctx);
      events.onToolCall?.(call.name, call.args, result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Tool errors go back to the model as data, so it can correct itself
      // instead of the caller hearing a stack trace.
      const payload = { error: message, hint_ar: 'البيانات اللي بعتها ناقصة. جرب تاني بشكل صحيح.' };
      events.onToolCall?.(call.name, call.args, payload);
      return payload;
    }
  }

  /**
   * Keep the prompt small: long transcripts cost latency and money, and a phone
   * call rarely needs more than the last few exchanges.
   */
  private trimHistory(): void {
    const MAX = 24;
    if (this.messages.length <= MAX) return;
    const system = this.messages[0];
    const rest = this.messages.slice(1);
    // Never start the kept window with an orphaned tool result.
    let start = rest.length - (MAX - 1);
    while (start < rest.length && rest[start].role === 'tool') start++;
    this.messages = [system, ...rest.slice(start)];
  }
}
