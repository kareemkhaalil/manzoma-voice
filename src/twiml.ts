import { config, publicUrl, wsUrl } from './config';

function xmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * The TwiML Twilio fetches when a call comes in.
 *
 * <Connect action> is where Twilio posts after the Conversation Relay session
 * ends, carrying any handoffData we sent — that is how a transfer to a human
 * survives the hangup of the AI leg.
 *
 * Every voice setting is explicit. Arabic is not in Conversation Relay's
 * documented default-language table, so nothing here may be left to a default.
 */
export function buildConnectTwiml(opts?: { greeting?: string }): string {
  const v = config.voice;
  const greeting = opts?.greeting ?? config.welcomeGreeting;

  const attrs = [
    `url="${xmlAttr(wsUrl())}"`,
    `welcomeGreeting="${xmlAttr(greeting)}"`,
    'welcomeGreetingInterruptible="speech"',
    `language="${xmlAttr(v.lang)}"`,
    `ttsLanguage="${xmlAttr(v.lang)}"`,
    `ttsProvider="${xmlAttr(v.ttsProvider)}"`,
    `voice="${xmlAttr(v.ttsVoice)}"`,
    `transcriptionLanguage="${xmlAttr(v.lang)}"`,
    `transcriptionProvider="${xmlAttr(v.sttProvider)}"`,
    `speechModel="${xmlAttr(v.sttModel)}"`,
    // Callers interrupt. Let them, and let a new reply preempt an old one.
    'interruptible="speech"',
    'interruptSensitivity="medium"',
    'preemptible="true"',
    // Without this, a caller who says "آلو" while the agent talks is not heard at all.
    'reportInputDuringAgentSpeech="dtmf"',
    'dtmfDetection="true"',
    // Reconnect instead of dropping the call if the WebSocket blips.
    'applicationReconnect="true"',
    'events="config-updated"',
  ].join(' ');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Connect action="${xmlAttr(publicUrl('/call-ended'))}">`,
    `    <ConversationRelay ${attrs} />`,
    '  </Connect>',
    '</Response>',
  ].join('\n');
}
