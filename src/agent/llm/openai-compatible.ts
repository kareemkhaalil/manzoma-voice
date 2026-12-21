import { LlmError, type LlmProvider, type Message, type ToolCall, type TurnRequest, type TurnResult } from './types';
import { looksLikeMissingModel, pickModel, summariseModels } from './model-selection';
import type { ToolSpec } from '../../tools';

export interface OpenAiCompatibleOptions {
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Tried in order when the configured model has been retired. */
  preferredModels?: string[];
  /** Extra headers, e.g. for OpenRouter. */
  headers?: Record<string, string>;
}

interface WireMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
}

/**
 * Works with any OpenAI-compatible /chat/completions endpoint: Groq, OpenAI,
 * Ollama, OpenRouter, vLLM. Streaming, so the first words reach TTS while the
 * model is still writing.
 */
export class OpenAiCompatibleProvider implements LlmProvider {
  readonly name: string;
  /** Mutable: replaced in place when the provider says the model is gone. */
  private model: string;

  constructor(private readonly opts: OpenAiCompatibleOptions) {
    this.name = opts.name;
    this.model = opts.model;
  }

  get currentModel(): string {
    return this.model;
  }

  private toWire(messages: Message[]): WireMessage[] {
    return messages.map((m) => {
      if (m.role === 'tool') {
        return { role: 'tool', content: m.content, tool_call_id: m.toolCallId ?? '' };
      }
      if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
        return {
          role: 'assistant',
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function' as const,
            function: { name: tc.name, arguments: JSON.stringify(tc.args) },
          })),
        };
      }
      return { role: m.role, content: m.content };
    });
  }

  async runTurn(req: TurnRequest): Promise<TurnResult> {
    const tools = req.tools.map((t: ToolSpec) => ({
      type: 'function' as const,
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));

    const body = {
      model: this.model,
      messages: this.toWire(req.messages),
      tools: tools.length > 0 ? tools : undefined,
      tool_choice: tools.length > 0 ? 'auto' : undefined,
      stream: true,
      temperature: 0.3,
      max_tokens: 400,
    };

    let attempt = 0;
    let repairedModel = false;

    // Free tiers rate-limit hard. A 429 mid-call is not a reason to drop the caller.
    for (;;) {
      try {
        return await this.streamOnce(body, req);
      } catch (err) {
        const status = err instanceof LlmError ? err.status : undefined;
        const detail = err instanceof LlmError ? err.detail ?? '' : '';

        // The model was retired out from under us. Ask what exists, switch once,
        // and say so. Never silently keep failing with a message that reads like
        // a bad key.
        if (!repairedModel && status !== undefined && looksLikeMissingModel(status, detail)) {
          repairedModel = true;
          const repair = await this.repairModel();
          if (repair.model) {
            this.model = repair.model;
            body.model = repair.model;
            console.warn(
              `[llm] ${this.name}: model "${repair.missing ?? 'configured'}" is not available. ` +
                `Switched to "${repair.model}". Set LLM_MODEL to pin a model, or run \`npm run models\` to list them.`
            );
            continue;
          }
          throw new LlmError(
            `${this.name} does not offer the model "${this.model}". Model IDs get retired. ` +
              (repair.available.length > 0
                ? `Available right now: ${summariseModels(repair.available)}. `
                : 'Could not fetch the model list. ') +
              `Set LLM_MODEL in .env, or see ${this.opts.baseUrl}/models.`,
            status,
            detail
          );
        }

        if ((status === 429 || (status !== undefined && status >= 500)) && attempt < 2) {
          attempt++;
          await sleep(600 * attempt, req.signal);
          continue;
        }
        throw err;
      }
    }
  }

  /** Ask the provider what it has, and choose a replacement. */
  private async repairModel(): Promise<{ model?: string; missing?: string; available: string[] }> {
    let available: string[] = [];
    try {
      available = await this.listModels();
    } catch {
      return { available: [] };
    }
    const pick = pickModel({
      configured: this.model,
      available,
      preferred: this.opts.preferredModels,
    });
    if (!pick || !pick.changed) return { available };
    return { model: pick.model, missing: pick.missing, available };
  }

  private async streamOnce(body: unknown, req: TurnRequest): Promise<TurnResult> {
    const res = await fetch(`${this.opts.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.opts.apiKey}`,
        ...(this.opts.headers ?? {}),
      },
      body: JSON.stringify(body),
      signal: req.signal,
    });

    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => '');
      throw new LlmError(`LLM HTTP ${res.status}: ${detail.slice(0, 300)}`, res.status, detail);
    }

    let text = '';
    const toolAcc = new Map<number, { id: string; name: string; args: string }>();

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let nl: number;
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;

        let json: any;
        try {
          json = JSON.parse(payload);
        } catch {
          continue;
        }
        const delta = json.choices?.[0]?.delta;
        if (!delta) continue;

        if (typeof delta.content === 'string' && delta.content.length > 0) {
          text += delta.content;
          req.onToken?.(delta.content);
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = typeof tc.index === 'number' ? tc.index : 0;
            const acc = toolAcc.get(idx) ?? { id: '', name: '', args: '' };
            if (tc.id) acc.id = tc.id;
            if (tc.function?.name) acc.name += tc.function.name;
            if (tc.function?.arguments) acc.args += tc.function.arguments;
            toolAcc.set(idx, acc);
          }
        }
      }
    }

    const toolCalls: ToolCall[] = [...toolAcc.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([idx, acc]) => ({
        id: acc.id || `call_${idx}_${Date.now()}`,
        name: acc.name,
        args: safeJson(acc.args),
      }))
      .filter((c) => c.name.length > 0);

    return { text: text.trim(), toolCalls };
  }

  async listModels(): Promise<string[]> {
    const res = await fetch(`${this.opts.baseUrl.replace(/\/$/, '')}/models`, {
      headers: { authorization: `Bearer ${this.opts.apiKey}` },
    });
    if (!res.ok) throw new LlmError(`models HTTP ${res.status}`, res.status);
    const json = (await res.json()) as { data?: Array<{ id: string }> };
    return (json.data ?? []).map((m) => m.id);
  }
}

function safeJson(s: string): Record<string, unknown> {
  if (!s.trim()) return {};
  try {
    const parsed = JSON.parse(s);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new LlmError('aborted'));
    });
  });
}
