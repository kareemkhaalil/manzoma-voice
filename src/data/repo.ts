import { tx, type Db } from './db';
import { normalizeArabic, toAsciiDigits } from './arabic';
import { DAY_NAMES_AR } from './seed/shop';
import { cairoNow, hhmmToMinutes, type CairoNow } from './time';

type P = Array<string | number | null>;

/** Query helpers: the driver returns plain objects, so cast at the boundary. */
function rows<T>(db: Db, sql: string, params: P = []): T[] {
  return db.all(sql, params) as unknown as T[];
}

function row<T>(db: Db, sql: string, params: P = []): T | undefined {
  const found = db.get(sql, params) as unknown as T | null;
  return found ?? undefined;
}

export interface ProductRow {
  id: number;
  sku: string;
  name_ar: string;
  name_en: string;
  category_ar: string;
  description_ar: string;
  price_piastres: number;
  search_text: string;
}

export interface VariantRow {
  id: number;
  product_id: number;
  size: string;
  color_ar: string;
  color_en: string;
  stock_qty: number;
  barcode: string;
}

export interface VariantWithProduct extends VariantRow {
  product_name_ar: string;
  price_piastres: number;
}

export interface HoursRow {
  day_of_week: number;
  opens: string;
  closes: string;
  is_closed: number;
  note_ar: string | null;
}

export interface OrderRow {
  id: number;
  order_number: string;
  created_at: string;
  call_sid: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  fulfillment: string;
  status: string;
  total_piastres: number;
  notes_ar: string | null;
}

export interface OrderItemRow {
  id: number;
  order_id: number;
  variant_id: number;
  qty: number;
  unit_price_piastres: number;
  product_name_ar: string;
  size: string;
  color_ar: string;
}

/**
 * Words that carry no product meaning in a shop question. A caller asks
 * "بكام التيشيرت القطن؟" and the catalogue says "تيشيرت قطن رجالي" — without
 * stripping both the question words and the Arabic definite article "ال", every
 * single-word match fails.
 */
const STOPWORDS = new Set([
  'بكام', 'كام', 'سعر', 'بكم', 'عندكم', 'عندكوا', 'عندك', 'فيه', 'فيها',
  'فاضل', 'متاح', 'موجود', 'عايز', 'عاوز', 'محتاج', 'من', 'في', 'على',
  'لو', 'سمحت', 'من فضلك', 'ايه', 'إيه', 'هو', 'هي', 'اللي', 'ده', 'دي',
  'حاجة', 'عندنا', 'ليه', 'هل', 'ولا',
]);

/** "التيشيرت" -> "تيشيرت". Only strips a genuine article, not "ال" inside a word. */
function stripArticle(token: string): string {
  return token.length > 3 && token.startsWith('ال') ? token.slice(2) : token;
}

export function searchProducts(db: Db, query: string, limit = 5): ProductRow[] {
  const q = normalizeArabic(query);
  if (!q) return [];

  const all = rows<ProductRow>(db, 'SELECT * FROM products ORDER BY id');

  const tokens = q
    .split(' ')
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map((t) => stripArticle(t))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));

  if (tokens.length === 0) return [];

  const scored: Array<{ row: ProductRow; score: number }> = [];

  for (const row of all) {
    const name = normalizeArabic(row.name_ar);
    const nameTokens = name.split(' ').map(stripArticle);
    const haystack = row.search_text;
    let score = 0;

    if (name === q) score += 100;
    if (name.includes(q)) score += 50;
    if (haystack.includes(q)) score += 25;

    for (const t of tokens) {
      if (nameTokens.includes(t)) score += 12;      // exact word in the product name
      else if (name.includes(t)) score += 8;        // part of a word in the name
      else if (haystack.includes(t)) score += 3;    // category / colour / description
    }

    // Reward covering more of what the caller said, so "بنطلون جينز" beats
    // "بنطلون قماش" for a caller who named both words.
    const covered = tokens.filter((t) => haystack.includes(t) || name.includes(t)).length;
    if (covered > 1) score += covered * 5;

    if (score > 0) scored.push({ row, score });
  }

  scored.sort((a, b) => b.score - a.score || a.row.id - b.row.id);
  return scored.slice(0, limit).map((s) => s.row);
}

export function getProduct(db: Db, id: number): ProductRow | undefined {
  return row<ProductRow>(db, 'SELECT * FROM products WHERE id = ?', [id]);
}

export function variantsForProduct(db: Db, productId: number): VariantRow[] {
  return rows<VariantRow>(db, 'SELECT * FROM variants WHERE product_id = ? ORDER BY size, color_ar', [productId]);
}

/**
 * Stock lookup. size / colour are optional: with neither, it reports the whole
 * matrix (so the agent can say "المقاسات الموجودة هي...").
 */
export function findVariants(
  db: Db,
  productId: number,
  opts: { size?: string; color?: string } = {}
): VariantRow[] {
  const all = variantsForProduct(db, productId);
  const wantSize = opts.size ? normalizeArabic(toAsciiDigits(opts.size)) : undefined;
  const wantColor = opts.color ? normalizeArabic(opts.color) : undefined;

  return all.filter((v) => {
    if (wantSize) {
      const vs = normalizeArabic(toAsciiDigits(v.size));
      // "L" must not match "XL": compare whole tokens.
      if (vs !== wantSize) return false;
    }
    if (wantColor && !colorMatches(wantColor, normalizeArabic(v.color_ar))) return false;
    return true;
  });
}

/**
 * Callers say "كحل" for "كحلي", "ابيض" for "أبيض". Compare the normalised forms
 * and allow a stem match, but only from three letters up so "بيج" cannot match
 * "أبيض".
 */
function colorMatches(wanted: string, stored: string): boolean {
  if (wanted === stored) return true;
  if (wanted.length >= 3 && stored.startsWith(wanted)) return true;
  if (stored.length >= 3 && wanted.startsWith(stored)) return true;
  return false;
}

export function sizesInStock(variants: VariantRow[]): string[] {
  return [...new Set(variants.filter((v) => v.stock_qty > 0).map((v) => v.size))];
}

export function colorsInStock(variants: VariantRow[]): string[] {
  return [...new Set(variants.filter((v) => v.stock_qty > 0).map((v) => v.color_ar))];
}

export function getVariant(db: Db, variantId: number): VariantWithProduct | undefined {
  return row<VariantWithProduct>(
    db,
    `SELECT v.*, p.name_ar AS product_name_ar, p.price_piastres
     FROM variants v JOIN products p ON p.id = v.product_id
     WHERE v.id = ?`,
    [variantId]
  );
}

export function getHours(db: Db): HoursRow[] {
  return rows<HoursRow>(db, 'SELECT * FROM shop_hours ORDER BY day_of_week');
}

export interface OpenState {
  open: boolean;
  /** e.g. "بنفتح الساعة ١١ الصبح" */
  summaryAr: string;
  now: CairoNow;
  today: HoursRow | undefined;
}

export function openState(db: Db, now: CairoNow = cairoNow()): OpenState {
  const hours = getHours(db);
  const today = hours.find((h) => h.day_of_week === now.dayOfWeek);

  if (!today || today.is_closed) {
    const next = nextOpenDay(hours, now.dayOfWeek);
    return {
      open: false,
      summaryAr: next
        ? `احنا مقفولين النهاردة، بنفتح ${DAY_NAMES_AR[next.day_of_week]} الساعة ${toArabicClock(next.opens)}`
        : 'احنا مقفولين النهاردة',
      now,
      today,
    };
  }

  const openMin = hhmmToMinutes(today.opens);
  const closeMin = hhmmToMinutes(today.closes);
  const isOpen = now.minutes >= openMin && now.minutes < closeMin;

  if (isOpen) {
    return {
      open: true,
      summaryAr: `احنا فاتحين دلوقتي، بنقفل الساعة ${toArabicClock(today.closes)}`,
      now,
      today,
    };
  }

  if (now.minutes < openMin) {
    return {
      open: false,
      summaryAr: `لسه مقفولين، بنفتح النهاردة الساعة ${toArabicClock(today.opens)}`,
      now,
      today,
    };
  }

  const next = nextOpenDay(hours, now.dayOfWeek);
  return {
    open: false,
    summaryAr: next
      ? `قفلنا النهاردة، بنفتح ${DAY_NAMES_AR[next.day_of_week]} الساعة ${toArabicClock(next.opens)}`
      : 'قفلنا النهاردة',
    now,
    today,
  };
}

function nextOpenDay(hours: HoursRow[], fromDay: number): HoursRow | undefined {
  for (let i = 1; i <= 7; i++) {
    const day = (fromDay + i) % 7;
    const row = hours.find((h) => h.day_of_week === day);
    if (row && !row.is_closed) return row;
  }
  return undefined;
}

function toArabicClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const words = ['اتناشر', 'واحدة', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة', 'عشرة', 'حداشر'];
  const hourWord = words[hour12 % 12];
  const period = h < 12 ? 'الصبح' : h < 17 ? 'بعد الضهر' : 'بالليل';
  return m === 0 ? `${hourWord} ${period}` : `${hourWord} و${m} دقيقة ${period}`;
}

export interface CreateOrderInput {
  items: Array<{ variantId: number; qty: number }>;
  customerName?: string;
  customerPhone?: string;
  fulfillment: 'pickup' | 'delivery';
  callSid?: string;
  notesAr?: string;
}

export interface CreatedOrder {
  order: OrderRow;
  items: Array<{ nameAr: string; size: string; colorAr: string; qty: number; unitPricePiastres: number }>;
}

export class StockError extends Error {
  constructor(message: string, readonly detail: Array<{ variantId: number; available: number; requested: number }>) {
    super(message);
    this.name = 'StockError';
  }
}

/**
 * Reserves stock and writes the order in one transaction. The voice agent must
 * never say "تم الطلب" for an order that did not land.
 */
export function createOrder(db: Db, input: CreateOrderInput): CreatedOrder {
  const now = cairoNow();
  const items = input.items.filter((i) => i.qty > 0);
  if (items.length === 0) throw new Error('empty_order');

  return tx(db, (): CreatedOrder => {
    const resolved: Array<{ v: VariantWithProduct; qty: number }> = [];
    const problems: Array<{ variantId: number; available: number; requested: number }> = [];

    for (const item of items) {
      const v = getVariant(db, item.variantId);
      if (!v) throw new Error(`unknown_variant:${item.variantId}`);
      if (v.stock_qty < item.qty) {
        problems.push({ variantId: item.variantId, available: v.stock_qty, requested: item.qty });
      }
      resolved.push({ v, qty: item.qty });
    }
    if (problems.length > 0) throw new StockError('insufficient_stock', problems);

    const total = resolved.reduce((sum, r) => sum + r.v.price_piastres * r.qty, 0);

    const info = db.run(
      `INSERT INTO orders (order_number, created_at, call_sid, customer_name, customer_phone, fulfillment, status, total_piastres, notes_ar)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'PENDING',
        now.iso,
        input.callSid ?? null,
        input.customerName ?? null,
        input.customerPhone ?? null,
        input.fulfillment,
        'reserved',
        total,
        input.notesAr ?? null,
      ]
    );

    const orderId = Number(info.lastInsertRowid);
    const orderNumber = `MNZ-${String(orderId).padStart(6, '0')}`;
    db.run('UPDATE orders SET order_number = ? WHERE id = ?', [orderNumber, orderId]);

    for (const r of resolved) {
      db.run(
        `INSERT INTO order_items (order_id, variant_id, qty, unit_price_piastres)
         VALUES (?, ?, ?, ?)`,
        [orderId, r.v.id, r.qty, r.v.price_piastres]
      );
      db.run('UPDATE variants SET stock_qty = stock_qty - ? WHERE id = ?', [r.qty, r.v.id]);
    }

    const order = row<OrderRow>(db, 'SELECT * FROM orders WHERE id = ?', [orderId]);
    if (!order) throw new Error('order_write_failed');

    return {
      order,
      items: resolved.map((r) => ({
        nameAr: r.v.product_name_ar,
        size: r.v.size,
        colorAr: r.v.color_ar,
        qty: r.qty,
        unitPricePiastres: r.v.price_piastres,
      })),
    };
  });
}

export function getOrder(db: Db, orderNumber: string): { order: OrderRow; items: OrderItemRow[] } | undefined {
  const order = row<OrderRow>(db, 'SELECT * FROM orders WHERE order_number = ?', [
    orderNumber.trim().toUpperCase(),
  ]);
  if (!order) return undefined;

  const items = rows<OrderItemRow>(
    db,
    `SELECT oi.*, p.name_ar AS product_name_ar, v.size, v.color_ar
     FROM order_items oi
     JOIN variants v ON v.id = oi.variant_id
     JOIN products p ON p.id = v.product_id
     WHERE oi.order_id = ?`,
    [order.id]
  );

  return { order, items };
}

export function recordCall(db: Db, callSid: string, fromNumber: string | undefined): void {
  db.run(
    `INSERT INTO calls (call_sid, started_at, from_number)
     VALUES (?, ?, ?)
     ON CONFLICT(call_sid) DO NOTHING`,
    [callSid, cairoNow().iso, fromNumber ?? null]
  );
}

export function endCall(db: Db, callSid: string, turns: number, outcome: string): void {
  db.run('UPDATE calls SET ended_at = ?, turns = ?, outcome = ? WHERE call_sid = ?', [
    cairoNow().iso,
    turns,
    outcome,
    callSid,
  ]);
}

export function bumpTurns(db: Db, callSid: string): void {
  db.run('UPDATE calls SET turns = turns + 1 WHERE call_sid = ?', [callSid]);
}
