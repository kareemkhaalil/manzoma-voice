import 'dotenv/config';
import path from 'node:path';

function env(key: string, fallback = ''): string {
  const v = process.env[key];
  return v === undefined || v === '' ? fallback : v;
}

function envBool(key: string, fallback = false): boolean {
  const v = process.env[key];
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

function envInt(key: string, fallback: number): number {
  const v = process.env[key];
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export type LlmProviderName = 'mock' | 'groq' | 'gemini' | 'openai' | 'ollama';

/**
 * The env var each provider's own documentation tells you to set. Groq calls it
 * GROQ_API_KEY, Google calls it GEMINI_API_KEY. Reading only LLM_API_KEY meant
 * anyone who followed the provider's docs, or the dashboard they just signed up
 * on, hit "needs LLM_API_KEY" with a perfectly good key already in .env.
 *
 * LLM_API_KEY still works for all of them, and is the only option for a custom
 * OpenAI-compatible endpoint.
 */
export const PROVIDER_KEY_NAMES: Record<LlmProviderName, string[]> = {
  mock: [],
  groq: ['GROQ_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  openai: ['OPENAI_API_KEY'],
  ollama: [],
};

export interface ResolvedKey {
  key: string;
  /** The env var the key came from, for logs. Never the key itself. */
  source?: string;
}

/**
 * Provider-specific name first (the documented one), then LLM_API_KEY as the
 * generic alias. Only one of them needs to be set.
 */
export function resolveApiKey(
  env: Record<string, string | undefined>,
  provider: LlmProviderName
): ResolvedKey {
  for (const name of PROVIDER_KEY_NAMES[provider] ?? []) {
    const value = env[name]?.trim();
    if (value) return { key: value, source: name };
  }
  const generic = env.LLM_API_KEY?.trim();
  if (generic) return { key: generic, source: 'LLM_API_KEY' };
  return { key: '' };
}

/** One error message that names every variable that would have worked. */
export function missingKeyMessage(provider: LlmProviderName): string {
  const names = [...(PROVIDER_KEY_NAMES[provider] ?? []), 'LLM_API_KEY'];
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
  return `LLM_PROVIDER=${provider} needs an API key. Set ${list} in .env. Any one of them is enough.`;
}

export interface VoiceSettings {
  lang: string;
  sttProvider: 'Deepgram' | 'Google';
  sttModel: string;
  ttsProvider: 'Google' | 'Amazon' | 'ElevenLabs';
  ttsVoice: string;
}

export const config = {
  port: envInt('PORT', 3000),
  publicHost: env('PUBLIC_HOST'),
  twilio: {
    accountSid: env('TWILIO_ACCOUNT_SID'),
    authToken: env('TWILIO_AUTH_TOKEN'),
    validateWebhook: envBool('VALIDATE_WEBHOOK', false),
    validateWs: envBool('VALIDATE_WS', false),
  },
  voice: {
    lang: env('VOICE_LANG', 'ar-EG'),
    sttProvider: env('VOICE_STT_PROVIDER', 'Deepgram') as VoiceSettings['sttProvider'],
    sttModel: env('VOICE_STT_MODEL', 'nova-3-general'),
    ttsProvider: env('VOICE_TTS_PROVIDER', 'Google') as VoiceSettings['ttsProvider'],
    ttsVoice: env('VOICE_TTS_VOICE', 'ar-XA-Wavenet-B'),
  } satisfies VoiceSettings,
  welcomeGreeting: env('WELCOME_GREETING', 'أهلاً بيك في محل النور. تحب تعرف إيه؟'),
  llm: {
    provider: env('LLM_PROVIDER', 'mock') as LlmProviderName,
    model: env('LLM_MODEL'),
    apiKey: resolveApiKey(process.env as Record<string, string | undefined>, env('LLM_PROVIDER', 'mock') as LlmProviderName).key,
    apiKeySource: resolveApiKey(process.env as Record<string, string | undefined>, env('LLM_PROVIDER', 'mock') as LlmProviderName).source,
    baseUrl: env('LLM_BASE_URL'),
  },
  maxToolRounds: envInt('MAX_TOOL_ROUNDS', 4),
  dbPath: env('DB_PATH', path.join(process.cwd(), 'data', 'shop.sqlite')),
  shopSlug: env('SHOP_SLUG', 'al-nour'),
};

/** wss URL Twilio should connect to, derived from PUBLIC_HOST. */
export function wsUrl(): string {
  const host = config.publicHost.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return `wss://${host}/ws`;
}

/** https URL for the TwiML webhook and the <Connect action> callback. */
export function publicUrl(pathname: string): string {
  const host = config.publicHost.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return `https://${host}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
}

export function assertVoiceConfigIsComplete(): string[] {
  const problems: string[] = [];
  if (!config.publicHost) problems.push('PUBLIC_HOST is empty: Twilio cannot reach you without a public tunnel host.');
  if (!config.twilio.accountSid.startsWith('AC')) problems.push('TWILIO_ACCOUNT_SID looks wrong (should start with AC).');
  if (config.voice.sttProvider === 'Google' && config.voice.sttModel === 'telephony') {
    problems.push(
      'Google STT does not support ar-EG on the "telephony" model. Set VOICE_STT_MODEL=long (or short).'
    );
  }
  return problems;
}
