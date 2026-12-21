import { config, type LlmProviderName } from '../../config';
import { GeminiProvider } from './gemini';
import { MockProvider } from './mock';
import { OpenAiCompatibleProvider } from './openai-compatible';
import type { LlmProvider } from './types';

export const DEFAULT_MODELS: Record<Exclude<LlmProviderName, 'mock'>, string> = {
  // Groq free tier: fast enough for phone calls, decent Egyptian Arabic.
  groq: 'llama-3.3-70b-versatile',
  // Gemini free tier: 500 requests/day on Flash-Lite. Check AI Studio for current limits.
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4o-mini',
  ollama: 'qwen2.5:7b',
};

const OPENAI_COMPATIBLE_BASE_URLS: Record<'groq' | 'openai' | 'ollama', string> = {
  groq: 'https://api.groq.com/openai/v1',
  openai: 'https://api.openai.com/v1',
  ollama: 'http://localhost:11434/v1',
};

export function createProvider(): LlmProvider {
  const { provider, model, apiKey, baseUrl } = config.llm;

  if (provider === 'mock') return new MockProvider();

  if (provider === 'gemini') {
    if (!apiKey) {
      throw new Error('LLM_PROVIDER=gemini needs LLM_API_KEY. Get one at https://aistudio.google.com/apikey');
    }
    return new GeminiProvider({ apiKey, model: model || DEFAULT_MODELS.gemini, baseUrl });
  }

  const base = baseUrl || OPENAI_COMPATIBLE_BASE_URLS[provider];
  if (!base) throw new Error(`unknown LLM_PROVIDER "${provider}"`);

  if (provider !== 'ollama' && !apiKey) {
    throw new Error(`LLM_PROVIDER=${provider} needs LLM_API_KEY.`);
  }

  return new OpenAiCompatibleProvider({
    name: provider,
    baseUrl: base,
    apiKey: apiKey || 'ollama',
    model: model || DEFAULT_MODELS[provider],
  });
}

export function describeProvider(): string {
  const { provider, model } = config.llm;
  if (provider === 'mock') return 'mock (offline, deterministic — no key needed)';
  return `${provider} / ${model || DEFAULT_MODELS[provider]}`;
}

export type { LlmProvider } from './types';
