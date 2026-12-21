/**
 * Arabic text normalisation.
 *
 * Callers say "بنطلون جينز", speech-to-text may hand us "بَنْطَلُون جِينْز",
 * and the product table stores "بنطلون جينز". Before any comparison we flatten
 * both sides through this. It also folds Arabic-Indic digits, because a caller
 * who says "٤٥٠" and a database that stores "450" must match.
 */

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

export function normalizeArabic(input: string): string {
  let s = input.normalize('NFKC');

  // Strip diacritics and Quranic marks.
  s = s.replace(TASHKEEL, '');

  // Unify letter shapes.
  s = s
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627') // آ أ إ ٱ -> ا
    .replace(/\u0649/g, '\u064A')                     // ى -> ي
    .replace(/\u0629/g, '\u0647')                     // ة -> ه
    .replace(/\u0624/g, '\u0648')                     // ؤ -> و
    .replace(/\u0626/g, '\u064A')                     // ئ -> ي
    .replace(/\u0640/g, '');                          // ـ tatweel

  // Digits -> ASCII.
  s = s.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)));
  s = s.replace(/[۰-۹]/g, (d) => String(EXTENDED_ARABIC_INDIC.indexOf(d)));

  // Latin case and punctuation.
  s = s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ');

  return s.replace(/\s+/g, ' ').trim();
}

/**
 * ASCII digits to Arabic-Indic, for text that is read inside an RTL sentence.
 * "المتاح مقاسات 30، 34، 36" reverses the groups when rendered right to left;
 * "٣٠، ٣٤، ٣٦" reads in the right order, and TTS says the same numbers.
 */
export function toArabicIndicDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => ARABIC_INDIC[Number(d)]);
}

/** Arabic-Indic digits the caller may have used, converted to ASCII. */
export function toAsciiDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXTENDED_ARABIC_INDIC.indexOf(d)));
}

/**
 * Prices are said out loud, so the agent formats them in Egyptian Arabic words
 * rather than digits: TTS reading "450" can come out as "four hundred fifty" in
 * an English voice, or as stilted MSA. Words are unambiguous.
 */
const ONES = ['صفر', 'واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة'];
const TEENS = ['عشرة', 'حداشر', 'اتناشر', 'تلاتاشر', 'أربعتاشر', 'خمستاشر', 'ستاشر', 'سبعتاشر', 'تمنتاشر', 'تسعتاشر'];
const TENS = ['', 'عشرة', 'عشرين', 'تلاتين', 'أربعين', 'خمسين', 'ستين', 'سبعين', 'تمانين', 'تسعين'];
const HUNDREDS = ['', 'مية', 'ميتين', 'تلاتمية', 'ربعمية', 'خمسمية', 'ستمية', 'سبعمية', 'تمنمية', 'تسعمية'];

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h > 0) parts.push(HUNDREDS[h]);
  if (rest >= 10 && rest < 20) {
    parts.push(TEENS[rest - 10]);
  } else {
    const t = Math.floor(rest / 10);
    const o = rest % 10;
    if (t > 0) parts.push(TENS[t]);
    if (o > 0) parts.push(ONES[o]);
  }
  return parts.join(' و');
}

/** 450000 piastres -> "أربعة آلاف وخمسمية جنيه" */
export function piastresToArabicEgp(piastres: number): string {
  const egp = Math.round(piastres / 100);
  const pounds = Math.floor(egp);
  const qirsh = Math.round((egp - pounds) * 100);

  let out: string;
  if (pounds === 0) {
    out = 'صفر جنيه';
  } else if (pounds < 1000) {
    out = `${below1000(pounds)} جنيه`;
  } else {
    const thousands = Math.floor(pounds / 1000);
    const remainder = pounds % 1000;
    let t: string;
    if (thousands === 1) t = 'ألف';
    else if (thousands === 2) t = 'ألفين';
    else if (thousands <= 10) t = `${below1000(thousands)} آلاف`;
    else t = `${below1000(thousands)} ألف`;
    out = remainder > 0 ? `${t} و${below1000(remainder)} جنيه` : `${t} جنيه`;
  }

  if (qirsh > 0) out += ` و${below1000(qirsh)} قرش`;
  return out;
}
