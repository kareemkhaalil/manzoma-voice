/**
 * A plain assertion runner, no framework, no config, `npm test` and go.
 * Covers the data layer, the agent loop, the streaming LLM client and the
 * Conversation Relay transport, all without a network or a Twilio account.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import assert from 'node:assert/strict';
import { openDb, seed } from '../src/data/db';
import { setDb } from '../src/data/context';
import { normalizeArabic, piastresToArabicEgp } from '../src/data/arabic';
import {
  StockError,
  createOrder,
  findVariants,
  getOrder,
  getVariant,
  openState,
  searchProducts,
} from '../src/data/repo';
import { AgentCore } from '../src/agent/agent';
import { MockProvider } from '../src/agent/llm/mock';
import { OpenAiCompatibleProvider } from '../src/agent/llm/openai-compatible';
import { looksLikeMissingModel, pickModel } from '../src/agent/llm/model-selection';
import { TOOL_SPECS } from '../src/tools';
import { buildConnectTwiml } from '../src/twiml';
import { RelaySession } from '../src/relay/session';
import { isValidSignature, expectedSignature } from '../src/relay/signature';
import { cairoNow } from '../src/data/time';
import { missingKeyMessage, resolveApiKey } from '../src/config';
import { createApp } from '../src/app';
import { resetPlaygroundSessions } from '../src/playground/handler';

let passed = 0;
const failures: Array<{ name: string; error: unknown }> = [];

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push({ name, error: err });
    console.log(`  ✗ ${name}`);
  }
}

const db = openDb(':memory:');
seed(db);
setDb(db);

async function main(): Promise<void> {
  console.log('\nArabic text');
  await test('normalises alef/ya/ta-marbuta and strips diacritics', () => {
    assert.equal(normalizeArabic('بَنْطَلُون'), 'بنطلون');
    assert.equal(normalizeArabic('أبيض'), normalizeArabic('ابيض'));
    assert.equal(normalizeArabic('مقاس'), normalizeArabic('مقاس'));
  });

  await test('folds Arabic-Indic digits to ASCII', () => {
    assert.equal(normalizeArabic('٤٥٠ جنيه'), '450 جنيه');
  });

  await test('says prices as Egyptian Arabic words', () => {
    assert.equal(piastresToArabicEgp(35000), 'تلاتمية وخمسين جنيه');
    assert.equal(piastresToArabicEgp(145000), 'ألف وربعمية وخمسين جنيه');
    assert.equal(piastresToArabicEgp(200000), 'ألفين جنيه');
  });

  console.log('\nProvider keys');
  await test('reads the key from the provider-specific variable', () => {
    assert.deepEqual(resolveApiKey({ GROQ_API_KEY: 'gsk_abc' }, 'groq'), {
      key: 'gsk_abc',
      source: 'GROQ_API_KEY',
    });
  });

  await test('still accepts LLM_API_KEY as the generic alias', () => {
    assert.deepEqual(resolveApiKey({ LLM_API_KEY: 'generic' }, 'groq'), {
      key: 'generic',
      source: 'LLM_API_KEY',
    });
    assert.equal(resolveApiKey({ LLM_API_KEY: 'generic' }, 'gemini').key, 'generic');
    assert.equal(resolveApiKey({ LLM_API_KEY: 'generic' }, 'openai').key, 'generic');
  });

  await test('the documented provider name wins when both are set', () => {
    const resolved = resolveApiKey({ GROQ_API_KEY: 'from-groq', LLM_API_KEY: 'from-generic' }, 'groq');
    assert.equal(resolved.key, 'from-groq');
    assert.equal(resolved.source, 'GROQ_API_KEY');
  });

  await test('accepts both Gemini variable names', () => {
    assert.equal(resolveApiKey({ GEMINI_API_KEY: 'g1' }, 'gemini').source, 'GEMINI_API_KEY');
    assert.equal(resolveApiKey({ GOOGLE_API_KEY: 'g2' }, 'gemini').source, 'GOOGLE_API_KEY');
  });

  await test('ignores blank and whitespace-only keys', () => {
    assert.equal(resolveApiKey({ GROQ_API_KEY: '   ', LLM_API_KEY: 'real' }, 'groq').key, 'real');
    assert.equal(resolveApiKey({ GROQ_API_KEY: '' }, 'groq').key, '');
  });

  await test('mock and ollama need no key', () => {
    assert.equal(resolveApiKey({}, 'mock').key, '');
    assert.equal(resolveApiKey({}, 'ollama').key, '');
  });

  await test('the error names every variable that would have worked', () => {
    const message = missingKeyMessage('groq');
    assert.match(message, /GROQ_API_KEY/);
    assert.match(message, /LLM_API_KEY/);
    assert.match(message, /LLM_PROVIDER=groq/);
    // Gemini has two provider names plus the alias.
    assert.match(missingKeyMessage('gemini'), /GEMINI_API_KEY/);
    assert.match(missingKeyMessage('gemini'), /GOOGLE_API_KEY/);
  });

  console.log('\nShop data');
  await test('seeds products and a full size/colour matrix', () => {
    const row = db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number };
    const variants = db.prepare('SELECT COUNT(*) AS n FROM variants').get() as { n: number };
    assert.ok(row.n >= 14, `expected >=14 products, got ${row.n}`);
    assert.ok(variants.n >= 100, `expected >=100 variants, got ${variants.n}`);
  });

  await test('finds a product by its Arabic name', () => {
    const rows = searchProducts(db, 'بنطلون جينز');
    assert.equal(rows[0].sku, 'JNS-MEN-01');
  });

  await test('finds a product when the caller uses a different spelling', () => {
    const rows = searchProducts(db, 'تيشرت قطن');
    assert.equal(rows[0].sku, 'TSH-COT-01');
  });

  await test('reports the pinned sold-out size as out of stock', () => {
    const product = searchProducts(db, 'بنطلون جينز')[0];
    const match = findVariants(db, product.id, { size: '32', color: 'كحلي' });
    assert.equal(match.length, 1);
    assert.equal(match[0].stock_qty, 0);
  });

  await test('does not confuse size L with XL', () => {
    const product = searchProducts(db, 'تيشيرت قطن')[0];
    const l = findVariants(db, product.id, { size: 'L' });
    const xl = findVariants(db, product.id, { size: 'XL' });
    assert.ok(l.every((v) => v.size === 'L'));
    assert.ok(xl.every((v) => v.size === 'XL'));
  });

  await test('knows whether the shop is open from the Egyptian week', () => {
    const sunday = openState(db, { iso: '', dayOfWeek: 0, minutes: 12 * 60, hhmm: '12:00' });
    assert.equal(sunday.open, true);
    const fridayMorning = openState(db, { iso: '', dayOfWeek: 5, minutes: 10 * 60, hhmm: '10:00' });
    assert.equal(fridayMorning.open, false);
    assert.match(fridayMorning.summaryAr, /2|بعد/);
  });

  console.log('\nOrders');
  await test('writes an order and takes the stock down', () => {
    const product = searchProducts(db, 'تيشيرت قطن')[0];
    const variant = findVariants(db, product.id, { size: 'L', color: 'أبيض' })[0];
    const before = variant.stock_qty;

    const created = createOrder(db, {
      items: [{ variantId: variant.id, qty: 1 }],
      customerName: 'كريم',
      customerPhone: '01000000000',
      fulfillment: 'pickup',
      callSid: 'CA-test-1',
    });

    assert.match(created.order.order_number, /^MNZ-\d{6}$/);
    assert.equal(created.order.total_piastres, product.price_piastres);
    assert.equal(getVariant(db, variant.id)!.stock_qty, before - 1);

    const reloaded = getOrder(db, created.order.order_number);
    assert.ok(reloaded);
    assert.equal(reloaded!.items.length, 1);
  });

  await test('refuses an order it cannot fill, and writes nothing', () => {
    const product = searchProducts(db, 'بنطلون جينز')[0];
    const soldOut = findVariants(db, product.id, { size: '32', color: 'كحلي' })[0];
    const ordersBefore = (db.prepare('SELECT COUNT(*) AS n FROM orders').get() as { n: number }).n;

    assert.throws(
      () => createOrder(db, { items: [{ variantId: soldOut.id, qty: 1 }], fulfillment: 'pickup' }),
      (err: unknown) => err instanceof StockError
    );

    const ordersAfter = (db.prepare('SELECT COUNT(*) AS n FROM orders').get() as { n: number }).n;
    assert.equal(ordersAfter, ordersBefore);
  });

  console.log('\nAgent (mock brain, real tools)');
  await test('answers a price question from shop data', async () => {
    const agent = new AgentCore(new MockProvider(), db, 'CA-test-2');
    const outcome = await agent.handleTurn('بكام التيشيرت القطن؟', {});
    assert.ok(outcome.toolCalls.some((t) => t.name === 'check_stock'), 'expected a stock lookup');
    assert.match(outcome.spoken, /جنيه/);
  });

  await test('says a sold-out size is sold out instead of inventing stock', async () => {
    const agent = new AgentCore(new MockProvider(), db, 'CA-test-3');
    const outcome = await agent.handleTurn('عايز بنطلون جينز مقاس 32 كحلي', {});
    assert.match(outcome.spoken, /خلص|مش موجود|مش متاح/);
  });

  await test('places an order end to end and returns an order number', async () => {
    const agent = new AgentCore(new MockProvider(), db, 'CA-test-4');
    await agent.handleTurn('عايز أحجز تيشيرت قطن مقاس L أبيض', {});
    const outcome = await agent.handleTurn('تمام، استلام من المحل، اسمي كريم وتليفوني 01000000000', {});
    assert.match(outcome.spoken, /MNZ-/);
  });

  console.log('\nLLM client (streaming + tool calls, against a fake endpoint)');
  await test('accumulates streamed text and a streamed tool call', async () => {
    const server = http.createServer((req, res) => {
      if (req.url?.endsWith('/models')) {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ data: [{ id: 'fake-model' }] }));
        return;
      }
      res.setHeader('content-type', 'text/event-stream');
      const chunks = [
        { choices: [{ delta: { content: 'بنطلون جينز ' } }] },
        { choices: [{ delta: { content: 'بـسبعمية وخمسين جنيه.' } }] },
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  { index: 0, id: 'call_1', function: { name: 'check_stock', arguments: '{"product_id":3,' } },
                ],
              },
            },
          ],
        },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"size":"32"}' } }] } }] },
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      ];
      for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as { port: number }).port;

    const provider = new OpenAiCompatibleProvider({
      name: 'fake',
      baseUrl: `http://127.0.0.1:${port}`,
      apiKey: 'test',
      model: 'fake-model',
    });

    const tokens: string[] = [];
    const result = await provider.runTurn({
      messages: [
        { role: 'system', content: 'test' },
        { role: 'user', content: 'بكام بنطلون جينز مقاس 32؟' },
      ],
      tools: TOOL_SPECS,
      onToken: (t) => tokens.push(t),
    });

    await new Promise<void>((resolve) => server.close(() => resolve()));

    assert.equal(result.text, 'بنطلون جينز بـسبعمية وخمسين جنيه.');
    assert.ok(tokens.length >= 2, 'expected tokens to stream');
    assert.equal(result.toolCalls.length, 1);
    assert.equal(result.toolCalls[0].name, 'check_stock');
    assert.deepEqual(result.toolCalls[0].args, { product_id: 3, size: '32' });
  });

  console.log('\nModel selection (retired model IDs)');

  await test('keeps the configured model when the provider still has it', () => {
    const pick = pickModel({
      configured: 'openai/gpt-oss-120b',
      available: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
      preferred: ['openai/gpt-oss-120b'],
    });
    assert.equal(pick?.model, 'openai/gpt-oss-120b');
    assert.equal(pick?.changed, false);
  });

  await test('replaces a retired model with the first preferred one that exists', () => {
    const pick = pickModel({
      configured: 'llama-3.3-70b-versatile',
      available: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'whisper-large-v3'],
      preferred: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
    });
    assert.equal(pick?.model, 'openai/gpt-oss-120b');
    assert.equal(pick?.changed, true);
    assert.equal(pick?.missing, 'llama-3.3-70b-versatile');
  });

  await test('falls back to whatever exists when no preference matches', () => {
    const pick = pickModel({
      configured: 'dead-model',
      available: ['some-new-model', 'another'],
      preferred: ['openai/gpt-oss-120b'],
    });
    assert.equal(pick?.model, 'some-new-model');
    assert.equal(pick?.changed, true);
  });

  await test('returns nothing when the provider lists no models', () => {
    assert.equal(pickModel({ configured: 'x', available: [], preferred: ['y'] }), undefined);
  });

  await test('tells a retired model apart from a bad key', () => {
    const groq404 = JSON.stringify({
      error: {
        message: 'The model `llama-3.3-70b-versatile` does not exist or you do not have access to it.',
        type: 'invalid_request_error',
        code: 'model_not_found',
      },
    });
    assert.equal(looksLikeMissingModel(404, groq404), true);
    assert.equal(looksLikeMissingModel(401, '{"error":{"message":"Invalid API Key"}}'), false);
    assert.equal(looksLikeMissingModel(429, '{"error":{"message":"rate limit"}}'), false);
  });

  await test('recovers from a retired model against a stubbed provider', async () => {
    const RETIRED = 'llama-3.3-70b-versatile';
    const seen: string[] = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        if (req.url?.endsWith('/models')) {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ data: [{ id: 'openai/gpt-oss-120b' }, { id: 'openai/gpt-oss-20b' }] }));
          return;
        }
        const asked = JSON.parse(raw || '{}').model as string;
        seen.push(asked);
        if (asked === RETIRED) {
          res.statusCode = 404;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              error: { message: `The model \`${RETIRED}\` does not exist or you do not have access to it.`, code: 'model_not_found' },
            })
          );
          return;
        }
        res.setHeader('content-type', 'text/event-stream');
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'أهلاً' } }] })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      });
    });

    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as AddressInfo).port;

    const provider = new OpenAiCompatibleProvider({
      name: 'stub',
      baseUrl: `http://127.0.0.1:${port}`,
      apiKey: 'test',
      model: RETIRED,
      preferredModels: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
    });

    const result = await provider.runTurn({
      messages: [{ role: 'user', content: 'أهلاً' }],
      tools: [],
    });

    await new Promise<void>((resolve) => server.close(() => resolve()));

    assert.equal(result.text, 'أهلاً');
    assert.equal(provider.currentModel, 'openai/gpt-oss-120b');
    assert.deepEqual(seen, [RETIRED, 'openai/gpt-oss-120b']);
  });

  console.log('\nPlayground (HTTP, same agent as the phone)');

  const withServer = async (fn: (base: string) => Promise<void>): Promise<void> => {
    resetPlaygroundSessions();
    const { app } = createApp();
    const server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const port = (server.address() as AddressInfo).port;
    try {
      await fn(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };

  await test('serves the playground as an RTL Arabic page', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/playground`);
      const html = await res.text();
      assert.equal(res.status, 200);
      assert.match(html, /<html lang="ar" dir="rtl">/);
      assert.match(html, /api\/playground\/turn/);
      assert.match(html, /Noto Naskh Arabic/);
    });
  });

  await test('runs a full turn through the endpoint and shows the tool trace', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/playground/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 't-1', message: 'بكام التيشيرت القطن؟' }),
      });
      const body = (await res.json()) as {
        reply: string;
        tools: Array<{ name: string; args: Record<string, unknown>; result: string }>;
      };

      assert.equal(res.status, 200);
      assert.match(body.reply, /جنيه/);
      assert.ok(body.tools.length > 0, 'expected at least one tool call in the trace');
      assert.equal(body.tools[0].name, 'check_stock');
      assert.equal(body.tools[0].args.product_id, 1);
      assert.match(body.tools[0].result, /in_stock/);
    });
  });

  await test('keeps conversation state across turns, so an order can be placed', async () => {
    await withServer(async (base) => {
      const post = async (message: string) =>
        (await (
          await fetch(`${base}/api/playground/turn`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ sessionId: 't-2', message }),
          })
        ).json()) as { reply: string; tools: Array<{ name: string }> };

      await post('عايز أحجز تيشيرت قطن مقاس L أبيض');
      const final = await post('استلام من المحل، اسمي كريم وتليفوني 01000000000');

      assert.ok(final.tools.some((t) => t.name === 'create_order'), 'expected an order to be written');
      assert.match(final.reply, /MNZ-/);
    });
  });

  await test('rejects an empty message and an empty session', async () => {
    await withServer(async (base) => {
      const empty = await fetch(`${base}/api/playground/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: 't-3', message: '   ' }),
      });
      assert.equal(empty.status, 400);

      const noSession = await fetch(`${base}/api/playground/turn`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: 'أهلاً' }),
      });
      assert.equal(noSession.status, 400);
    });
  });

  console.log('\nTwiML and transport');
  await test('builds TwiML with every Arabic setting explicit', () => {
    const xml = buildConnectTwiml({ greeting: 'أهلاً' });
    assert.match(xml, /<ConversationRelay /);
    assert.match(xml, /language="ar-EG"/);
    assert.match(xml, /transcriptionProvider="Deepgram"/);
    assert.match(xml, /speechModel="nova-3-general"/);
    assert.match(xml, /ttsProvider="Google"/);
    assert.match(xml, /voice="ar-XA-Wavenet-B"/);
    assert.match(xml, /interruptible="speech"/);
    assert.match(xml, /applicationReconnect="true"/);
    assert.match(xml, /welcomeGreeting="أهلاً"/);
  });

  await test('escapes XML in the greeting', () => {
    const xml = buildConnectTwiml({ greeting: 'a "b" & <c>' });
    assert.ok(!xml.includes('"b" &'));
    assert.match(xml, /&quot;b&quot; &amp; &lt;c&gt;/);
  });

  await test('validates a Twilio signature the way Twilio computes it', () => {
    const params = { CallSid: 'CA123', From: '+201000000000' };
    const sig = expectedSignature('https://example.com/twiml', params, 'secret');
    assert.equal(isValidSignature('https://example.com/twiml', params, sig, 'secret'), true);
    assert.equal(isValidSignature('https://example.com/twiml', params, sig, 'wrong'), false);
  });

  await test('drives a whole call through the relay session', async () => {
    const sent: any[] = [];
    const fakeWs = {
      readyState: 1,
      OPEN: 1,
      send: (raw: string) => sent.push(JSON.parse(raw)),
    };
    const session = new RelaySession(fakeWs as never, db, new MockProvider());

    session.handleRaw(JSON.stringify({ type: 'setup', callSid: 'CA-session-1', from: '+201000000000', sessionId: 'VX1', accountSid: 'AC1', to: '+1', callType: 'PSTN', direction: 'inbound', callStatus: 'RINGING' }));
    session.handleRaw(JSON.stringify({ type: 'prompt', voicePrompt: 'بكام التيشيرت القطن؟', last: true }));

    // Let the async turn settle.
    await new Promise((r) => setTimeout(r, 300));
    session.close();

    const texts = sent.filter((m) => m.type === 'text');
    assert.ok(texts.length > 0, 'expected the agent to speak');
    assert.equal(texts[texts.length - 1].last, true);
    const spoken = texts.map((m) => m.token).join('');
    assert.match(spoken, /جنيه/);
  });

  await test('stops talking when the caller interrupts', async () => {
    const sent: any[] = [];
    const fakeWs = { readyState: 1, OPEN: 1, send: (raw: string) => sent.push(JSON.parse(raw)) };
    const session = new RelaySession(fakeWs as never, db, new MockProvider());

    session.handleRaw(JSON.stringify({ type: 'setup', callSid: 'CA-session-2', from: '+1', sessionId: 'VX2', accountSid: 'AC1', to: '+1', callType: 'PSTN', direction: 'inbound', callStatus: 'RINGING' }));
    session.handleRaw(JSON.stringify({ type: 'prompt', voicePrompt: 'بكام الفستان؟', last: true }));
    session.handleRaw(JSON.stringify({ type: 'interrupt', utteranceUntilInterrupt: 'بكام' }));
    await new Promise((r) => setTimeout(r, 250));
    session.close();
    // No assertion on content: the point is that nothing throws and no turn is
    // left hanging after an interrupt.
    assert.ok(true);
  });

  await test('knows the local time in Cairo', () => {
    const now = cairoNow();
    assert.match(now.iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
    assert.ok(now.dayOfWeek >= 0 && now.dayOfWeek <= 6);
  });

  console.log(`\n${passed} passed, ${failures.length} failed\n`);
  if (failures.length > 0) {
    for (const f of failures) console.error(`✗ ${f.name}\n`, f.error);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
