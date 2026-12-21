import { AgentCore } from './agent';
import { config } from '../config';
import type { LlmProvider } from './llm/types';
import type { Db } from '../data/db';

/**
 * The one place a conversation is created.
 *
 * The phone path (Conversation Relay over the WebSocket) and the browser
 * playground both call this. If they each built their own AgentCore, the two
 * would drift: a prompt change here, a tool added there, and the page would stop
 * being a fair test of what a caller actually hears.
 */
export function startAgentSession(llm: LlmProvider, db: Db, sessionId: string): AgentCore {
  const agent = new AgentCore(llm, db, sessionId);
  // Twilio speaks the welcome greeting itself, so it is never generated. Seed it
  // anyway so the model knows what the caller already heard.
  agent.seedGreeting(config.welcomeGreeting);
  return agent;
}
