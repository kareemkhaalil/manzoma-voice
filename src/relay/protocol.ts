/**
 * Wire format for Twilio Conversation Relay.
 * Source: https://www.twilio.com/docs/voice/conversationrelay/websocket-messages
 */

export interface SetupMessage {
  type: 'setup';
  sessionId: string;
  accountSid: string;
  callSid: string;
  from: string;
  to: string;
  callType: string;
  direction: string;
  callStatus: string;
  customParameters?: Record<string, string>;
}

export interface PromptMessage {
  type: 'prompt';
  voicePrompt: string;
  lang?: string;
  last: boolean;
}

export interface InterruptMessage {
  type: 'interrupt';
  utteranceUntilInterrupt?: string;
  durationUntilInterruptMs?: number;
}

export interface DtmfMessage {
  type: 'dtmf';
  digit: string;
}

export interface ErrorMessage {
  type: 'error';
  description: string;
}

export interface InfoMessage {
  type: 'info';
  name: string;
  value: unknown;
}

export type InboundMessage =
  | SetupMessage
  | PromptMessage
  | InterruptMessage
  | DtmfMessage
  | ErrorMessage
  | InfoMessage;

export type OutboundMessage =
  | { type: 'text'; token: string; last?: boolean; interruptible?: boolean; preemptible?: boolean }
  | { type: 'play'; source: string; loop?: number; interruptible?: boolean }
  | { type: 'sendDigits'; digits: string }
  | { type: 'language'; ttsLanguage?: string; transcriptionLanguage?: string; hints?: string }
  | { type: 'config'; language?: unknown; session?: unknown }
  | { type: 'end'; handoffData?: string };

export function parseInbound(raw: string): InboundMessage | undefined {
  try {
    const parsed = JSON.parse(raw) as { type?: string };
    if (!parsed || typeof parsed.type !== 'string') return undefined;
    return parsed as InboundMessage;
  } catch {
    return undefined;
  }
}
