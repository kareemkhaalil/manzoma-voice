/**
 * Seed data for one shop: "محل النور" (Al Nour Clothing), a clothing shop in
 * Damietta. Synthetic demo data, shaped like a real small Egyptian clothing
 * shop's inventory: a size x colour matrix per product, prices in EGP, and the
 * Egyptian week (Friday opens after prayer, shops trade late).
 *
 * None of this is customer data. No real merchant, order or phone number is in
 * this repository.
 */

export interface SeedProduct {
  sku: string;
  nameAr: string;
  nameEn: string;
  categoryAr: string;
  descriptionAr: string;
  /** EGP, whole pounds. Converted to piastres on insert. */
  priceEgp: number;
  sizes: string[];
  colors: Array<{ ar: string; en: string }>;
}

export const SHOP = {
  slug: 'al-nour',
  nameAr: 'محل النور',
  nameEn: 'Al Nour Clothing',
  cityAr: 'دمياط',
  phone: '+20570000000',
  addressAr: 'شارع الجيش، دمياط',
  deliveryNoteAr: 'التوصيل داخل دمياط ب٢٥ جنيه، ومجاناً للطلبات فوق ١٠٠٠ جنيه',
} as const;

const CLOTHING_COLORS = {
  black: { ar: 'أسود', en: 'black' },
  white: { ar: 'أبيض', en: 'white' },
  navy: { ar: 'كحلي', en: 'navy' },
  beige: { ar: 'بيج', en: 'beige' },
  grey: { ar: 'رمادي', en: 'grey' },
  olive: { ar: 'زيتي', en: 'olive' },
  red: { ar: 'أحمر', en: 'red' },
} as const;

const LETTER_SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
const WAIST_SIZES = ['30', '32', '34', '36', '38'];

export const PRODUCTS: SeedProduct[] = [
  {
    sku: 'TSH-COT-01',
    nameAr: 'تيشيرت قطن رجالي',
    nameEn: 'Men cotton t-shirt',
    categoryAr: 'تيشيرتات',
    descriptionAr: 'قطن مصري ١٠٠٪، قصّة عادية',
    priceEgp: 350,
    sizes: LETTER_SIZES,
    colors: [CLOTHING_COLORS.white, CLOTHING_COLORS.black, CLOTHING_COLORS.navy, CLOTHING_COLORS.grey],
  },
  {
    sku: 'TSH-OVR-01',
    nameAr: 'تيشيرت أوفرسايز',
    nameEn: 'Oversized t-shirt',
    categoryAr: 'تيشيرتات',
    descriptionAr: 'قصّة واسعة، قطن ثقيل',
    priceEgp: 450,
    sizes: ['M', 'L', 'XL', 'XXL'],
    colors: [CLOTHING_COLORS.black, CLOTHING_COLORS.beige, CLOTHING_COLORS.olive],
  },
  {
    sku: 'JNS-MEN-01',
    nameAr: 'بنطلون جينز رجالي',
    nameEn: 'Men jeans',
    categoryAr: 'بناطيل',
    descriptionAr: 'جينز استرتش، قصّة مستقيمة',
    priceEgp: 750,
    sizes: WAIST_SIZES,
    colors: [CLOTHING_COLORS.navy, CLOTHING_COLORS.black],
  },
  {
    sku: 'PNT-FAB-01',
    nameAr: 'بنطلون قماش',
    nameEn: 'Cotton-twill trousers',
    categoryAr: 'بناطيل',
    descriptionAr: 'قماش صيفي، مناسب للشغل',
    priceEgp: 650,
    sizes: WAIST_SIZES,
    colors: [CLOTHING_COLORS.beige, CLOTHING_COLORS.grey, CLOTHING_COLORS.black],
  },
  {
    sku: 'SHT-CLS-01',
    nameAr: 'قميص كلاسيك',
    nameEn: 'Classic shirt',
    categoryAr: 'قمصان',
    descriptionAr: 'قميص نص كم، قطن',
    priceEgp: 550,
    sizes: LETTER_SIZES,
    colors: [CLOTHING_COLORS.white, CLOTHING_COLORS.navy],
  },
  {
    sku: 'HOD-01',
    nameAr: 'هودي قطن',
    nameEn: 'Hoodie',
    categoryAr: 'سويت شيرت',
    descriptionAr: 'هودي بقبعة، قطن مبطّن',
    priceEgp: 700,
    sizes: ['M', 'L', 'XL'],
    colors: [CLOTHING_COLORS.black, CLOTHING_COLORS.grey, CLOTHING_COLORS.olive],
  },
  {
    sku: 'JKT-DNM-01',
    nameAr: 'جاكيت جينز',
    nameEn: 'Denim jacket',
    categoryAr: 'جاكيتات',
    descriptionAr: 'جاكيت جينز، مناسب للبرد',
    priceEgp: 1100,
    sizes: ['M', 'L', 'XL'],
    colors: [CLOTHING_COLORS.navy, CLOTHING_COLORS.black],
  },
  {
    sku: 'DRS-EVE-01',
    nameAr: 'فستان سواريه',
    nameEn: 'Evening dress',
    categoryAr: 'فساتين',
    descriptionAr: 'فستان مطرّز، مناسب للمناسبات',
    priceEgp: 1450,
    sizes: ['S', 'M', 'L'],
    colors: [CLOTHING_COLORS.navy, CLOTHING_COLORS.red],
  },
  {
    sku: 'BLZ-01',
    nameAr: 'بلوزة حريمي',
    nameEn: 'Women blouse',
    categoryAr: 'بلوزات',
    descriptionAr: 'بلوزة كتان، كم طويل',
    priceEgp: 400,
    sizes: LETTER_SIZES,
    colors: [CLOTHING_COLORS.beige, CLOTHING_COLORS.white, CLOTHING_COLORS.olive],
  },
  {
    sku: 'TNC-01',
    nameAr: 'تونيك طويل',
    nameEn: 'Long tunic',
    categoryAr: 'بلوزات',
    descriptionAr: 'تونيك واسع، قطن',
    priceEgp: 380,
    sizes: ['S', 'M', 'L', 'XL'],
    colors: [CLOTHING_COLORS.black, CLOTHING_COLORS.beige],
  },
  {
    sku: 'HJB-COT-01',
    nameAr: 'حجاب قطن',
    nameEn: 'Cotton headscarf',
    categoryAr: 'إيشاربات',
    descriptionAr: 'حجاب قطن، مقاس ١٨٠ في ٧٠',
    priceEgp: 150,
    sizes: ['مقاس واحد'],
    colors: [CLOTHING_COLORS.black, CLOTHING_COLORS.white, CLOTHING_COLORS.beige, CLOTHING_COLORS.olive],
  },
  {
    sku: 'ABY-01',
    nameAr: 'عباية سادة',
    nameEn: 'Plain abaya',
    categoryAr: 'عبايات',
    descriptionAr: 'عباية سادة، قماش كريب',
    priceEgp: 900,
    sizes: ['M', 'L', 'XL'],
    colors: [CLOTHING_COLORS.black, CLOTHING_COLORS.navy],
  },
  {
    sku: 'PJM-01',
    nameAr: 'بيجامة قطن',
    nameEn: 'Cotton pyjama set',
    categoryAr: 'بيجامات',
    descriptionAr: 'بيجامة قطن، نص كم',
    priceEgp: 320,
    sizes: ['M', 'L', 'XL'],
    colors: [CLOTHING_COLORS.grey, CLOTHING_COLORS.navy],
  },
  {
    sku: 'SCK-COT-03',
    nameAr: 'شرابات قطن ٣ أزواج',
    nameEn: 'Cotton socks, 3 pairs',
    categoryAr: 'إكسسوارات',
    descriptionAr: '٣ أزواج شرابات قطن',
    priceEgp: 90,
    sizes: ['مقاس واحد'],
    colors: [CLOTHING_COLORS.white, CLOTHING_COLORS.black],
  },
  {
    sku: 'BLT-LTR-01',
    nameAr: 'حزام جلد',
    nameEn: 'Leather belt',
    categoryAr: 'إكسسوارات',
    descriptionAr: 'حزام جلد طبيعي',
    priceEgp: 220,
    sizes: ['M', 'L'],
    colors: [CLOTHING_COLORS.black, CLOTHING_COLORS.beige],
  },
  {
    sku: 'BAG-SHD-01',
    nameAr: 'شنطة كتف',
    nameEn: 'Shoulder bag',
    categoryAr: 'شنط',
    descriptionAr: 'شنطة كتف جلد صناعي',
    priceEgp: 600,
    sizes: ['مقاس واحد'],
    colors: [CLOTHING_COLORS.black, CLOTHING_COLORS.beige],
  },
];

/**
 * Stock is generated deterministically from the sku+size+colour so the demo and
 * the tests always see the same numbers. A few cells are pinned so the demo has
 * a reliable "sold out in your size" moment.
 */
const STOCK_OVERRIDES: Record<string, number> = {
  'JNS-MEN-01|32|كحلي': 0,   // the demo's sold-out case
  'JNS-MEN-01|34|كحلي': 3,
  'JNS-MEN-01|32|أسود': 2,
  'TSH-COT-01|L|أبيض': 5,
  'TSH-COT-01|XL|أبيض': 0,
  'TSH-COT-01|L|أسود': 6,
  'DRS-EVE-01|M|كحلي': 1,
  'HOD-01|L|رمادي': 0,
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function stockFor(sku: string, size: string, colorAr: string): number {
  const key = `${sku}|${size}|${colorAr}`;
  const override = STOCK_OVERRIDES[key];
  if (override !== undefined) return override;
  return hash(key) % 9; // 0..8
}

/**
 * Egyptian shop week. Friday is the quiet morning; everything else runs late.
 * 0 = Sunday ... 6 = Saturday.
 */
export const HOURS = [
  { dayOfWeek: 0, opens: '11:00', closes: '23:00', isClosed: 0, noteAr: null },
  { dayOfWeek: 1, opens: '11:00', closes: '23:00', isClosed: 0, noteAr: null },
  { dayOfWeek: 2, opens: '11:00', closes: '23:00', isClosed: 0, noteAr: null },
  { dayOfWeek: 3, opens: '11:00', closes: '23:00', isClosed: 0, noteAr: null },
  { dayOfWeek: 4, opens: '11:00', closes: '23:00', isClosed: 0, noteAr: null },
  { dayOfWeek: 5, opens: '14:00', closes: '23:00', isClosed: 0, noteAr: 'الجمعة بنفتح بعد الصلاة' },
  { dayOfWeek: 6, opens: '11:00', closes: '23:00', isClosed: 0, noteAr: null },
];

export const DAY_NAMES_AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
