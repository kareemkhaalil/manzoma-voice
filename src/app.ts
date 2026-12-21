import express, { type Express } from 'express';
import { createProvider, describeProvider } from './agent/llm';
import { config, publicUrl, wsUrl } from './config';
import { getDb } from './data/context';
import { piastresToArabicEgp } from './data/arabic';
import type { Db } from './data/db';
import type { LlmProvider } from './agent/llm/types';
import { handlePlaygroundTurn } from './playground/handler';
import { PLAYGROUND_HTML } from './playground/page';
import { isValidSignature } from './relay/signature';
import { buildConnectTwiml } from './twiml';

export interface AppBundle {
  app: Express;
  db: Db;
  llm: LlmProvider;
}

/**
 * Every HTTP route. Kept apart from server.ts so tests can mount the app on an
 * ephemeral port without opening a WebSocket or binding a fixed one.
 */
export function createApp(): AppBundle {
  const db = getDb();
  const llm = createProvider();

  const app = express();
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json({ limit: '16kb' }));

  /** Twilio fetches this when a call arrives. */
  app.post('/twiml', (req, res) => {
    if (config.twilio.validateWebhook) {
      const url = publicUrl('/twiml');
      const params = req.body as Record<string, string>;
      const sig = req.header('X-Twilio-Signature');
      if (!isValidSignature(url, params, sig, config.twilio.authToken)) {
        console.warn('[twiml] rejected: bad X-Twilio-Signature');
        res.status(403).type('text/plain').send('bad signature');
        return;
      }
    }

    console.log(`[twiml] call from ${req.body?.From ?? '?'} -> ${wsUrl()}`);
    res.type('text/xml').send(buildConnectTwiml());
  });

  /** <Connect action> target: the call is over. */
  app.post('/call-ended', (req, res) => {
    const handoff = req.body?.HandoffData as string | undefined;
    console.log(`[call-ended] ${req.body?.CallSid ?? '?'} handoffData=${handoff ?? 'none'}`);
    res
      .type('text/xml')
      .send(
        '<?xml version="1.0" encoding="UTF-8"?><Response><Say language="ar-EG">شكراً لاتصالك بمحل النور. حد من الفريق هيكلمك لو محتاج حاجة.</Say></Response>'
      );
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true, voice: config.voice, llm: describeProvider() });
  });

  // --- browser playground ---------------------------------------------------

  app.get('/playground', (_req, res) => {
    res.type('html').send(PLAYGROUND_HTML);
  });

  app.get('/api/playground/info', (_req, res) => {
    res.json({
      greeting: config.welcomeGreeting,
      brain: describeProvider(),
      lang: config.voice.lang,
      stt: `${config.voice.sttProvider}/${config.voice.sttModel}`,
      tts: `${config.voice.ttsProvider}/${config.voice.ttsVoice}`,
    });
  });

  app.post('/api/playground/turn', async (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!sessionId || sessionId.length > 100) {
      res.status(400).json({ error: 'sessionId مطلوب (أقل من 100 حرف).' });
      return;
    }
    if (!message) {
      res.status(400).json({ error: 'الرسالة فاضية.' });
      return;
    }
    if (message.length > 500) {
      res.status(400).json({ error: 'الرسالة طويلة أوي. خليها أقل من 500 حرف.' });
      return;
    }

    try {
      const turn = await handlePlaygroundTurn(sessionId, message);
      res.json(turn);
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      console.error('[playground] turn failed:', detail);
      res.status(500).json({ error: `حصلت مشكلة: ${detail}` });
    }
  });

  /**
   * A small read-only view of what the agent did. Handy in the demo video: the
   * order shows up here while the call is still going.
   */
  app.get('/dashboard', (_req, res) => {
    const calls = db.all(
      'SELECT call_sid, started_at, ended_at, from_number, turns, outcome FROM calls ORDER BY id DESC LIMIT 10'
    ) as Array<Record<string, unknown>>;
    const orders = db.all(
      'SELECT order_number, created_at, customer_name, customer_phone, fulfillment, status, total_piastres FROM orders ORDER BY id DESC LIMIT 10'
    ) as Array<Record<string, unknown>>;

    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    res.type('html').send(`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>محل النور · المكالمات والطلبات</title>
<style>
 body{font-family:system-ui,sans-serif;margin:24px;background:#faf9f7;color:#1a1a1a}
 h1{font-size:20px;margin:0 0 4px} h2{font-size:15px;margin:28px 0 8px;color:#555}
 table{border-collapse:collapse;width:100%;font-size:13px;background:#fff}
 th,td{border:1px solid #e3e0da;padding:6px 10px;text-align:right}
 th{background:#f2efe9;font-weight:600}
 .muted{color:#888;font-size:12px}
</style></head><body>
<h1>محل النور · لوحة المكالمات</h1>
<div class="muted">Voice agent: ${esc(describeProvider())} · STT ${esc(config.voice.sttProvider)}/${esc(config.voice.sttModel)} · TTS ${esc(config.voice.ttsProvider)}/${esc(config.voice.ttsVoice)}</div>
<h2>آخر المكالمات</h2>
<table><tr><th>Call SID</th><th>بدأت</th><th>انتهت</th><th>من</th><th>عدد الردود</th><th>النتيجة</th></tr>
${calls.map((c) => `<tr><td>${esc(String(c.call_sid).slice(0, 12))}…</td><td>${esc(c.started_at)}</td><td>${esc(c.ended_at)}</td><td>${esc(c.from_number)}</td><td>${esc(c.turns)}</td><td>${esc(c.outcome)}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">لا يوجد بعد</td></tr>'}
</table>
<h2>آخر الطلبات</h2>
<table><tr><th>رقم الطلب</th><th>التاريخ</th><th>العميل</th><th>التليفون</th><th>الاستلام</th><th>الحالة</th><th>الإجمالي</th></tr>
${orders.map((o) => `<tr><td>${esc(o.order_number)}</td><td>${esc(o.created_at)}</td><td>${esc(o.customer_name)}</td><td>${esc(o.customer_phone)}</td><td>${esc(o.fulfillment)}</td><td>${esc(o.status)}</td><td>${esc(piastresToArabicEgp(Number(o.total_piastres)))}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">لا يوجد بعد</td></tr>'}
</table>
</body></html>`);
  });

  return { app, db, llm };
}
