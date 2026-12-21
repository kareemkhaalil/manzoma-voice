import { startAgentSession } from '../agent/runtime';
import { createProvider } from '../agent/llm';
import { getDb } from '../data/context';
import type { AgentCore } from '../agent/agent';
import type { LlmProvider } from '../agent/llm/types';

export interface ToolTrace {
  name: string;
  args: Record<string, unknown>;
  /** Compact view of what the tool returned, for the trace line. */
  result: string;
  failed: boolean;
}

export interface PlaygroundTurn {
  reply: string;
  tools: ToolTrace[];
  handoff?: string;
}

interface Session {
  agent: AgentCore;
  lastUsed: number;
}

const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 50;

const sessions = new Map<string, Session>();
let llm: LlmProvider | undefined;

/** One provider for the whole process: it is a stateless wrapper over HTTP. */
function provider(): LlmProvider {
  if (!llm) llm = createProvider();
  return llm;
}

function prune(now: number): void {
  for (const [id, session] of sessions) {
    if (now - session.lastUsed > SESSION_TTL_MS) sessions.delete(id);
  }
  while (sessions.size > MAX_SESSIONS) {
    const oldest = [...sessions.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
    if (!oldest) break;
    sessions.delete(oldest[0]);
  }
}

function sessionFor(sessionId: string): AgentCore {
  const now = Date.now();
  prune(now);

  const existing = sessions.get(sessionId);
  if (existing) {
    existing.lastUsed = now;
    return existing.agent;
  }

  // Same construction as a phone call, from the same factory.
  const agent = startAgentSession(provider(), getDb(), `play-${sessionId}`);
  sessions.set(sessionId, { agent, lastUsed: now });
  return agent;
}

/** Test seam: forget every conversation. */
export function resetPlaygroundSessions(): void {
  sessions.clear();
}

function summarise(result: unknown): { text: string; failed: boolean } {
  if (result === null || typeof result !== 'object') return { text: String(result), failed: false };
  const record = result as Record<string, unknown>;
  const failed = typeof record.error === 'string';

  // Prefer the fields that actually answer the question, in the order a person
  // reads them, rather than dumping the whole object.
  // summaryAr and hint_ar are left out on purpose: the reply bubble already
  // says that text, and repeating it buries the facts that matter in the trace.
  const keys = [
    'error',
    'found',
    'in_stock',
    'ok',
    'name_ar',
    'price_ar',
    'order_number',
    'total_ar',
    'open_now',
    'open_now_ar',
  ];
  const parts: string[] = [];
  for (const key of keys) {
    if (record[key] === undefined) continue;
    const value = record[key];
    parts.push(`${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  }
  if (parts.length === 0) parts.push(JSON.stringify(record).slice(0, 240));
  return { text: parts.join('   ').slice(0, 400), failed };
}

/**
 * One turn of the browser playground.
 *
 * Deliberately thin: it calls the same AgentCore, the same tools and the same
 * database the phone path uses. Nothing about the agent is duplicated here.
 */
export async function handlePlaygroundTurn(sessionId: string, message: string): Promise<PlaygroundTurn> {
  const agent = sessionFor(sessionId);
  const tools: ToolTrace[] = [];

  const outcome = await agent.handleTurn(message, {
    onToolCall: (name, args, result) => {
      const { text, failed } = summarise(result);
      tools.push({ name, args, result: text, failed });
    },
  });

  return {
    reply: outcome.spoken.trim(),
    tools,
    handoff: outcome.handoff?.reason,
  };
}
