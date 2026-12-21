import { LlmError, type LlmProvider, type Message, type ToolCall, type TurnRequest, type TurnResult } from './types';
import type { ToolSpec } from '../../tools';

export interface GeminiOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
}

interface GeminiPart {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
}

/**
 * Gemini via the REST generateContent endpoint.
 *
 * Non-streaming on purpose: Gemini's streaming shape for function calls differs
 * enough from OpenAI's that keeping one simple path here is worth the ~300 ms.
 * The OpenAI-compatible provider is the streaming one; use it if latency matters
 * more than model choice.
 */
export class GeminiProvider implements LlmProvider {
  readonly name = 'gemini';

  constructor(private readonly opts: GeminiOptions) {}

  private get baseUrl(): string {
    return (this.opts.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  }

  private toContents(messages: Message[]): { system: string; contents: Array<{ role: string; parts: GeminiPart[] }> } {
    const systemParts: string[] = [];
    const contents: Array<{ role: string; parts: GeminiPart[] }> = [];

    for (const m of messages) {
      if (m.role === 'system') {
        systemParts.push(m.content);
        continue;
      }
      if (m.role === 'user') {
        contents.push({ role: 'user', parts: [{ text: m.content }] });
        continue;
      }
      if (m.role === 'assistant') {
        const parts: GeminiPart[] = [];
        if (m.content) parts.push({ text: m.content });
        for (const tc of m.toolCalls ?? []) parts.push({ functionCall: { name: tc.name, args: tc.args } });
        if (parts.length > 0) contents.push({ role: 'model', parts });
        continue;
      }
      if (m.role === 'tool') {
        contents.push({
          role: 'user',
          parts: [{ functionResponse: { name: m.toolName ?? 'tool', response: { result: m.content } } }],
        });
      }
    }

    return { system: systemParts.join('\n\n'), contents };
  }

  async runTurn(req: TurnRequest): Promise<TurnResult> {
    const { system, contents } = this.toContents(req.messages);
    const body = {
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents,
      tools: req.tools.length > 0 ? [{ functionDeclarations: req.tools.map(toDeclaration) }] : undefined,
      generationConfig: { temperature: 0.3, maxOutputTokens: 500 },
    };

    let attempt = 0;
    for (;;) {
      const res = await fetch(`${this.baseUrl}/models/${this.opts.model}:generateContent?key=${encodeURIComponent(this.opts.apiKey)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: req.signal,
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        const retryable = res.status === 429 || res.status >= 500;
        if (retryable && attempt < 2) {
          attempt++;
          await sleep(600 * attempt);
          continue;
        }
        throw new LlmError(`Gemini HTTP ${res.status}: ${detail.slice(0, 300)}`, res.status);
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
      };
      const parts = json.candidates?.[0]?.content?.parts ?? [];

      let text = '';
      const toolCalls: ToolCall[] = [];
      for (const p of parts) {
        if (typeof p.text === 'string') text += p.text;
        if (p.functionCall) {
          toolCalls.push({
            id: `gem_${p.functionCall.name}_${toolCalls.length}`,
            name: p.functionCall.name,
            args: p.functionCall.args ?? {},
          });
        }
      }

      // Gemini has no token stream here, so hand the whole reply over at once.
      if (text && req.onToken) req.onToken(text);
      return { text: text.trim(), toolCalls };
    }
  }

  async listModels(): Promise<string[]> {
    const res = await fetch(`${this.baseUrl}/models?key=${encodeURIComponent(this.opts.apiKey)}`);
    if (!res.ok) throw new LlmError(`Gemini models HTTP ${res.status}`, res.status);
    const json = (await res.json()) as { models?: Array<{ name: string }> };
    return (json.models ?? []).map((m) => m.name.replace(/^models\//, ''));
  }
}

function toDeclaration(t: ToolSpec): Record<string, unknown> {
  return { name: t.name, description: t.description, parameters: t.parameters };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
