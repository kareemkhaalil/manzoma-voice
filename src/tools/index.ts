import type { Db } from '../data/db';
import { piastresToArabicEgp, toArabicIndicDigits, toAsciiDigits } from '../data/arabic';
import {
  StockError,
  colorsInStock,
  createOrder,
  findVariants,
  getHours,
  getOrder,
  getProduct,
  getVariant,
  openState,
  searchProducts,
  sizesInStock,
} from '../data/repo';
import { DAY_NAMES_AR, SHOP } from '../data/seed/shop';

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ToolContext {
  db: Db;
  callSid: string;
  /** Set when a tool asks for a human, so the transport can end the call. */
  handoff?: { reason: string };
}

export type ToolHandler = (args: Record<string, unknown>, ctx: ToolContext) => unknown;

export interface Tool {
  spec: ToolSpec;
  handler: ToolHandler;
}

class ToolInputError extends Error {}

function str(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  if (typeof v !== 'string' || v.trim() === '') {
    throw new ToolInputError(`missing or empty string field "${key}"`);
  }
  return v.trim();
}

function optStr(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') throw new ToolInputError(`field "${key}" must be a string`);
  return v.trim();
}

function num(args: Record<string, unknown>, key: string): number {
  const v = args[key];
  const n = typeof v === 'string' ? Number(toAsciiDigits(v)) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) {
    throw new ToolInputError(`field "${key}" must be a number`);
  }
  return n;
}

function optNum(args: Record<string, unknown>, key: string): number | undefined {
  if (args[key] === undefined || args[key] === null || args[key] === '') return undefined;
  return num(args, key);
}

// ---------------------------------------------------------------------------
// search_products
// ---------------------------------------------------------------------------
const searchProductsTool: Tool = {
  spec: {
    name: 'search_products',
    description:
      'Find products in the shop by what the caller called them, in Arabic or English. ' +
      'Call this first whenever the caller names an item and you do not already have its product_id. ' +
      'Returns up to 5 matches with product_id, name, and price.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'What the caller is looking for, e.g. "بنطلون جينز" or "فستان".',
        },
      },
      required: ['query'],
    },
  },
  handler: (args, ctx) => {
    const query = str(args, 'query');
    const rows = searchProducts(ctx.db, query, 5);

    if (rows.length === 0) {
      return {
        found: false,
        summaryAr: `مفيش عندنا حاجة اسمها ${query}.`,
        hint_ar: 'اسأل العميل يوصف الحاجة بشكل تاني، أو قول له تشكيلة اللي عندك.',
      };
    }

    return {
      found: true,
      products: rows.map((p) => ({
        product_id: p.id,
        name_ar: p.name_ar,
        name_en: p.name_en,
        category_ar: p.category_ar,
        price_egp: p.price_piastres / 100,
        price_ar: piastresToArabicEgp(p.price_piastres),
      })),
      summaryAr:
        rows.length === 1
          ? `${rows[0].name_ar} بـ${piastresToArabicEgp(rows[0].price_piastres)}`
          : `لقيت ${rows.length} حاجات: ` + rows.map((r) => r.name_ar).join('، '),
    };
  },
};

// ---------------------------------------------------------------------------
// check_stock
// ---------------------------------------------------------------------------
const checkStockTool: Tool = {
  spec: {
    name: 'check_stock',
    description:
      'Check whether a product is in stock, optionally for a specific size and/or colour. ' +
      'Use the product_id from search_products. If the caller asked about a size or colour, ' +
      'pass it here, never guess availability.',
    parameters: {
      type: 'object',
      properties: {
        product_id: { type: 'number', description: 'product_id from search_products' },
        size: { type: 'string', description: 'Size as the caller said it, e.g. "L", "XL", "32", "مقاس واحد".' },
        color: { type: 'string', description: 'Colour in Arabic, e.g. "كحلي", "أبيض".' },
      },
      required: ['product_id'],
    },
  },
  handler: (args, ctx) => {
    const productId = num(args, 'product_id');
    const size = optStr(args, 'size');
    const color = optStr(args, 'color');

    const product = getProduct(ctx.db, productId);
    if (!product) throw new ToolInputError(`no product with product_id ${productId}`);

    const all = findVariants(ctx.db, productId);
    const matched = findVariants(ctx.db, productId, { size, color });
    const available = matched.filter((v) => v.stock_qty > 0);

    const priceAr = piastresToArabicEgp(product.price_piastres);

    if (matched.length === 0) {
      return {
        in_stock: false,
        matched_variant: false,
        name_ar: product.name_ar,
        price_ar: priceAr,
        sizes_available: sizesInStock(all),
        colors_available: colorsInStock(all),
        summaryAr: `${product.name_ar} مش موجود بالمقاس أو اللون ده. المتاح: مقاسات ${toArabicIndicDigits(sizesInStock(all).join('، '))}، ألوان ${colorsInStock(all).join('، ')}.`,
      };
    }

    const variants = matched.map((v) => ({
      variant_id: v.id,
      size: v.size,
      color_ar: v.color_ar,
      stock_qty: v.stock_qty,
    }));

    if (available.length === 0) {
      const alternative = matched.find((v) => v.stock_qty > 0);
      return {
        in_stock: false,
        matched_variant: true,
        name_ar: product.name_ar,
        price_ar: priceAr,
        variants,
        sizes_available: sizesInStock(all),
        colors_available: colorsInStock(all),
        summaryAr: `${product.name_ar} بـ${priceAr}، بس ${size ? `مقاس ${toArabicIndicDigits(size)}` : 'اللي انت عايزه'}${color ? ` باللون ${color}` : ''} خلص. المتاح مقاسات ${toArabicIndicDigits(sizesInStock(all).join('، '))}.`,
        hint_ar: 'اقترح المقاس أو اللون المتاح لو مناسب للعميل.',
        alternative_variant_id: alternative?.id,
      };
    }

    return {
      in_stock: true,
      matched_variant: true,
      name_ar: product.name_ar,
      price_ar: priceAr,
      variants,
      summaryAr: `${product.name_ar} بـ${priceAr}، ومتاح.`,
    };
  },
};

// ---------------------------------------------------------------------------
// get_shop_hours
// ---------------------------------------------------------------------------
const getHoursTool: Tool = {
  spec: {
    name: 'get_shop_hours',
    description: 'Get whether the shop is open right now and the opening hours for the week.',
    parameters: { type: 'object', properties: {}, required: [] },
  },
  handler: (_args, ctx) => {
    const state = openState(ctx.db);
    const week = getHours(ctx.db).map((h) => ({
      day_ar: DAY_NAMES_AR[h.day_of_week],
      closed: h.is_closed === 1,
      opens: h.opens,
      closes: h.closes,
      note_ar: h.note_ar,
    }));

    return {
      open_now: state.open,
      today_day_ar: DAY_NAMES_AR[state.now.dayOfWeek],
      local_time: state.now.hhmm,
      summaryAr: state.summaryAr,
      week,
      delivery_note_ar: SHOP.deliveryNoteAr,
      address_ar: SHOP.addressAr,
    };
  },
};

// ---------------------------------------------------------------------------
// create_order
// ---------------------------------------------------------------------------
const createOrderTool: Tool = {
  spec: {
    name: 'create_order',
    description:
      'Place an order for one or more items. Only call this after the caller has confirmed ' +
      'exactly what they want, in which size and colour, and how they will get it. ' +
      'Get variant_id from check_stock. If stock is short, the order fails and nothing is written.',
    parameters: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'One entry per item being ordered.',
          items: {
            type: 'object',
            properties: {
              variant_id: { type: 'number', description: 'variant_id from check_stock' },
              qty: { type: 'number', description: 'How many. Defaults to 1.' },
            },
            required: ['variant_id'],
          },
        },
        customer_name: { type: 'string', description: 'Caller name, if they gave it.' },
        customer_phone: {
          type: 'string',
          description: 'Callback phone number the caller gave, digits only, e.g. 01000000000.',
        },
        fulfillment: {
          type: 'string',
          enum: ['pickup', 'delivery'],
          description: 'pickup = they collect from the shop, delivery = sent to them.',
        },
        notes_ar: { type: 'string', description: 'Anything else the caller asked for.' },
      },
      required: ['items', 'fulfillment'],
    },
  },
  handler: (args, ctx) => {
    const rawItems = args.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      throw new ToolInputError('"items" must be a non-empty array');
    }
    const items = rawItems.map((raw, i) => {
      if (typeof raw !== 'object' || raw === null) throw new ToolInputError(`items[${i}] must be an object`);
      const rec = raw as Record<string, unknown>;
      const variantId = num(rec, 'variant_id');
      const qty = optNum(rec, 'qty') ?? 1;
      if (qty <= 0) throw new ToolInputError(`items[${i}].qty must be greater than 0`);
      return { variantId, qty };
    });

    const fulfillment = str(args, 'fulfillment');
    if (fulfillment !== 'pickup' && fulfillment !== 'delivery') {
      throw new ToolInputError('"fulfillment" must be "pickup" or "delivery"');
    }

    try {
      const created = createOrder(ctx.db, {
        items,
        customerName: optStr(args, 'customer_name'),
        customerPhone: optStr(args, 'customer_phone'),
        fulfillment,
        callSid: ctx.callSid,
        notesAr: optStr(args, 'notes_ar'),
      });

      const totalAr = piastresToArabicEgp(created.order.total_piastres);
      return {
        ok: true,
        order_number: created.order.order_number,
        total_egp: created.order.total_piastres / 100,
        total_ar: totalAr,
        fulfillment,
        items: created.items.map((i) => ({
          name_ar: i.nameAr,
          size: i.size,
          color_ar: i.colorAr,
          qty: i.qty,
          unit_price_ar: piastresToArabicEgp(i.unitPricePiastres),
        })),
        summaryAr: `الطلب رقم ${created.order.order_number}، الإجمالي ${totalAr}.`,
      };
    } catch (err) {
      if (err instanceof StockError) {
        const detail = err.detail.map((d) => {
          const v = getVariant(ctx.db, d.variantId);
          const label = v ? `${v.product_name_ar} مقاس ${v.size} لون ${v.color_ar}` : `variant ${d.variantId}`;
          return `${label}: مطلوب ${d.requested}، متاح ${d.available}`;
        });
        return {
          ok: false,
          reason: 'insufficient_stock',
          detail: err.detail,
          summaryAr: `معلش، ${detail.join('، و')}.`,
          hint_ar: 'الطلب ما اتحفظش. قول للعميل إن الحاجة مش متاحة بالكمية دي واقترح بديل.',
        };
      }
      throw err;
    }
  },
};

// ---------------------------------------------------------------------------
// get_order_status
// ---------------------------------------------------------------------------
const orderStatusTool: Tool = {
  spec: {
    name: 'get_order_status',
    description: 'Look up an order the caller already placed, by its order number (e.g. MNZ-000123).',
    parameters: {
      type: 'object',
      properties: { order_number: { type: 'string', description: 'e.g. MNZ-000123' } },
      required: ['order_number'],
    },
  },
  handler: (args, ctx) => {
    const orderNumber = str(args, 'order_number');
    const found = getOrder(ctx.db, orderNumber);
    if (!found) {
      return {
        found: false,
        summaryAr: `مفيش طلب بالرقم ${orderNumber}.`,
        hint_ar: 'اسأل العميل يتأكد من رقم الطلب.',
      };
    }
    const { order, items } = found;
    return {
      found: true,
      order_number: order.order_number,
      status: order.status,
      fulfillment: order.fulfillment,
      total_ar: piastresToArabicEgp(order.total_piastres),
      created_at: order.created_at,
      items: items.map((i) => ({ name_ar: i.product_name_ar, size: i.size, color_ar: i.color_ar, qty: i.qty })),
      summaryAr: `الطلب ${order.order_number} حالته ${order.status === 'reserved' ? 'محجوز ومستني التأكيد' : order.status}، إجماليه ${piastresToArabicEgp(order.total_piastres)}.`,
    };
  },
};

// ---------------------------------------------------------------------------
// handoff_to_human
// ---------------------------------------------------------------------------
const handoffTool: Tool = {
  spec: {
    name: 'handoff_to_human',
    description:
      'Hand the call to a person. Use it when the caller is upset, asks for a human, or asks ' +
      'something you genuinely cannot answer from the shop data (complaints, refunds on old ' +
      'orders, custom tailoring).',
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string', description: 'One short sentence, in Arabic, why.' } },
      required: ['reason'],
    },
  },
  handler: (args, ctx) => {
    const reason = str(args, 'reason');
    ctx.handoff = { reason };
    return {
      ok: true,
      summaryAr: 'قول للعميل إنك هتحوّله لحد من الفريق، وبعدها اقفل.',
    };
  },
};

export const TOOLS: Tool[] = [
  searchProductsTool,
  checkStockTool,
  getHoursTool,
  createOrderTool,
  orderStatusTool,
  handoffTool,
];

export const TOOL_SPECS: ToolSpec[] = TOOLS.map((t) => t.spec);

export function runTool(name: string, args: Record<string, unknown>, ctx: ToolContext): unknown {
  const tool = TOOLS.find((t) => t.spec.name === name);
  if (!tool) throw new ToolInputError(`unknown tool "${name}"`);
  return tool.handler(args, ctx);
}
