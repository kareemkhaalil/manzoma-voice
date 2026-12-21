import type { ToolSpec } from '../../tools';

export type Role = 'system' | 'user' | 'assistant' | 'tool';

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface Message {
  role: Role;
  content: string;
  /** assistant messages that asked for tools */
  toolCalls?: ToolCall[];
  /** tool messages: which call this answers */
  toolCallId?: string;
  toolName?: string;
}

export interface TurnRequest {
  messages: Message[];
  tools: ToolSpec[];
  signal?: AbortSignal;
  /** Called with each chunk of assistant text as it arrives, for early TTS. */
  onToken?: (token: string) => void;
}

export interface TurnResult {
  text: string;
  toolCalls: ToolCall[];
}

export interface LlmProvider {
  readonly name: string;
  runTurn(req: TurnRequest): Promise<TurnResult>;
}

export class LlmError extends Error {
  constructor(message: string, readonly status?: number, readonly detail?: string) {
    super(message);
    this.name = 'LlmError';
  }
}
