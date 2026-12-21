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
    apiKey: env('LLM_API_KEY'),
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
