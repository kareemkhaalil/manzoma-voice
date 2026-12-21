import { searchProducts } from '../../data/repo';
import { getDb } from '../../data/context';
import { normalizeArabic } from '../../data/arabic';
import type { LlmProvider, Message, TurnRequest, TurnResult, ToolCall } from './types';

/**
 * A deterministic, offline stand-in for an LLM.
 *
 * It exists so the whole agent — tools, order writing, Arabic replies, the
 * WebSocket transport — can be run and tested with no API key, no network and
 * no Twilio minutes. It is deliberately dumb: keyword matching, not language
 * understanding. Set LLM_PROVIDER=groq or gemini for the real thing.
 *
 * Because it drives the same tools the real model would, it is a fair test of
 * everything except language quality.
 */
export class MockProvider implements LlmProvider {
  readonly name = 'mock';

  async runTurn(req: TurnRequest): Promise<TurnResult> {
    const lastMessage = req.messages[req.messages.length - 1];

    // The newest message is a tool result: say it out loud.
    if (lastMessage?.role === 'tool') return this.phraseToolResult(lastMessage);

    const lastUser = [...req.messages].reverse().find((m) => m.role === 'user');
    const raw = (lastUser?.content ?? '').trim();
    const t = normalizeArabic(raw);

    if (!t) return say('أيوه، معاك.');

    // --- handoff -----------------------------------------------------------
    if (/موظف|حد من الفريق|بني ادم|مدير|شكوى|استرجاع|استبدال|تفصيل/.test(t)) {
      return call('handoff_to_human', { reason: raw.slice(0, 80) });
    }

    // --- hours -------------------------------------------------------------
    if (/مفتوح|بتقفلوا|بتفتحوا|مواعيد|امتي.*(تفتح|تقفل)|ساعات/.test(t)) {
      return call('get_shop_hours', {});
    }

    // --- order status ------------------------------------------------------
    const orderMatch = t.match(/mnz-?\s*(\d{3,6})/i);
    if (orderMatch) return call('get_order_status', { order_number: `MNZ-${orderMatch[1].padStart(6, '0')}` });

    if (/^(اهلا|السلام|هاي|هلا|صباح|مساء)/.test(t)) {
      return say('أهلاً بيك. تحب تعرف سعر حاجة، ولا مقاس موجود، ولا مواعيد المحل؟');
    }

    if (/شكرا|متشكر|خلاص|سلام/.test(t)) {
      return say('تحت أمرك. يوم سعيد.');
    }

    // --- the order is already written; don't write it twice ----------------
    if (lastOrderNumber(req.messages)) {
      return say('تمام، الطلب محجوز ومستني تأكيدنا. حاجة تانية؟');
    }

    // --- confirm a pending order -------------------------------------------
    // Only when this message does not name a new product: "عايز أحجز تيشيرت"
    // is a new item, "استلام من المحل" is a confirmation.
    const pending = findPendingVariant(req.messages);
    const namesProduct = lookupProduct(raw) !== undefined;
    if (pending !== undefined && !namesProduct && looksLikeConfirmation(t)) {
      return call('create_order', {
        items: [{ variant_id: pending, qty: 1 }],
        ...(extractName(raw) ? { customer_name: extractName(raw) } : {}),
        ...(extractPhone(raw) ? { customer_phone: extractPhone(raw) } : {}),
        fulfillment: /توصيل|يوصل|هوصلني/.test(t) ? 'delivery' : 'pickup',
      });
    }

    // --- price / stock -----------------------------------------------------
    if (/بكام|كام|سعر|فاضل|متاح|موجود|مقاس|لون|مخزون|عندكوا/.test(t)) {
      const productId = lookupProduct(raw);
      if (!productId) return say('بتسأل عن أنهي حاجة؟ قولي اسم الحاجة.');
      return call('check_stock', {
        product_id: productId,
        ...(extractSize(t) ? { size: extractSize(t) } : {}),
        ...(extractColor(t) ? { color: extractColor(t) } : {}),
      });
    }

    // --- intent to buy -----------------------------------------------------
    if (/عايز|عاوز|اطلب|احجز|هاخد|محتاج/.test(t)) {
      const productId = lookupProduct(raw);
      if (!productId) return say('عايز حاجة إيه بالظبط؟');
      return call('check_stock', {
        product_id: productId,
        ...(extractSize(t) ? { size: extractSize(t) } : {}),
        ...(extractColor(t) ? { color: extractColor(t) } : {}),
      });
    }

    return say('ممكن توضحلي أكتر؟ أنا بجاوب على الأسعار والمقاسات والمواعيد والطلبات.');
  }

  private phraseToolResult(msg: Message): TurnResult {
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(msg.content) as Record<string, unknown>;
    } catch {
      return say('معلش، حصلت مشكلة. ممكن تعيد؟');
    }

    if (data.error) return say('معلش، ممكن تقولها تاني بشكل تاني؟');

    if (data.ok === true && typeof data.order_number === 'string') {
      return say(`${String(data.summaryAr)} هنكلمك للتأكيد. حاجة تانية؟`);
    }

    if (typeof data.summaryAr === 'string') {
      if (data.in_stock === true) return say(`${String(data.summaryAr)} عايز أحجزهولك؟`);
      return say(String(data.summaryAr));
    }

    return say('تمام.');
  }
}

/** The order number if one was already written in this conversation. */
function lastOrderNumber(messages: Message[]): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'tool') continue;
    try {
      const data = JSON.parse(m.content) as Record<string, unknown>;
      if (data.ok === true && typeof data.order_number === 'string') return data.order_number;
    } catch {
      // ignore
    }
  }
  return undefined;
}

/** The variant the caller was just told is available, if any. */
function findPendingVariant(messages: Message[]): number | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'tool') continue;
    try {
      const data = JSON.parse(m.content) as Record<string, unknown>;
      if (data.in_stock === true && Array.isArray(data.variants) && data.variants.length > 0) {
        const first = data.variants[0] as { variant_id?: number; stock_qty?: number };
        if (typeof first.variant_id === 'number' && (first.stock_qty ?? 0) > 0) return first.variant_id;
      }
    } catch {
      // ignore
    }
  }
  return undefined;
}

function looksLikeConfirmation(t: string): boolean {
  return /استلام|توصيل|احجز|أكد|اكد|تمام|ماشي|ايوة|أيوه|اسمي|تليفوني|رقمي|هاخده|اطلبه/.test(t);
}

function lookupProduct(raw: string): number | undefined {
  const rows = searchProducts(getDb(), raw, 1);
  return rows[0]?.id;
}

function call(name: string, args: Record<string, unknown>): TurnResult {
  const toolCall: ToolCall = { id: `mock-${Math.random().toString(36).slice(2, 10)}`, name, args };
  return { text: '', toolCalls: [toolCall] };
}

function say(text: string): TurnResult {
  return { text, toolCalls: [] };
}

function extractSize(t: string): string | undefined {
  const letter = t.match(/(?:^|\s)(xxl|xl|xs|s|m|l)(?:\s|$)/i);
  if (letter) return letter[1].toUpperCase();
  const waist = t.match(/(?:^|\s)(2[89]|3[0-9]|4[0-4])(?:\s|$)/);
  if (waist) return waist[1];
  return undefined;
}

function extractColor(t: string): string | undefined {
  const colors = ['اسود', 'ابيض', 'كحلي', 'بيج', 'رمادي', 'زيتي', 'احمر'];
  for (const c of colors) if (t.includes(c)) return c;
  return undefined;
}

function extractPhone(raw: string): string | undefined {
  const digits = raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const m = digits.match(/01\d{9}|\+?20\d{9,10}|\d{8,}/);
  return m ? m[0] : undefined;
}

function extractName(raw: string): string | undefined {
  const m = raw.match(/اسمي\s+([^\s،,.]+)/);
  return m ? m[1] : undefined;
}
