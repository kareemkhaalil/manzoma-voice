import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { normalizeArabic } from './arabic';
import { HOURS, PRODUCTS, SHOP, stockFor } from './seed/shop';

export type Db = Database.Database;

// Works both from src (tsx) and from dist (tsc), so no asset-copy build step.
function schemaPath(): string {
  const candidates = [
    path.join(__dirname, 'schema.sql'),
    path.join(process.cwd(), 'src', 'data', 'schema.sql'),
  ];
  const found = candidates.find((c) => fs.existsSync(c));
  if (!found) throw new Error(`schema.sql not found. Looked in: ${candidates.join(', ')}`);
  return found;
}

export function openDb(dbPath: string): Db {
  const dir = path.dirname(dbPath);
  if (dir && dir !== '.' && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(fs.readFileSync(schemaPath(), 'utf8'));
  return db;
}

export function isSeeded(db: Db): boolean {
  const row = db.prepare('SELECT COUNT(*) AS n FROM products').get() as { n: number };
  return row.n > 0;
}

/** Idempotent: wipes the catalogue tables and rewrites them. Orders are kept. */
export function seed(db: Db): { products: number; variants: number } {
  const insertProduct = db.prepare(
    `INSERT INTO products (sku, name_ar, name_en, category_ar, description_ar, price_piastres, search_text)
     VALUES (@sku, @nameAr, @nameEn, @categoryAr, @descriptionAr, @pricePiastres, @searchText)`
  );
  const insertVariant = db.prepare(
    `INSERT INTO variants (product_id, size, color_ar, color_en, stock_qty, barcode)
     VALUES (@productId, @size, @colorAr, @colorEn, @stockQty, @barcode)`
  );
  const insertHours = db.prepare(
    `INSERT OR REPLACE INTO shop_hours (day_of_week, opens, closes, is_closed, note_ar)
     VALUES (@dayOfWeek, @opens, @closes, @isClosed, @noteAr)`
  );

  let productCount = 0;
  let variantCount = 0;

  const run = db.transaction(() => {
    db.exec('DELETE FROM order_items');
    db.exec('DELETE FROM orders');
    db.exec('DELETE FROM variants');
    db.exec('DELETE FROM products');
    db.exec('DELETE FROM shop_hours');

    for (const p of PRODUCTS) {
      const searchText = normalizeArabic(
        [p.nameAr, p.nameEn, p.categoryAr, p.descriptionAr, ...p.colors.map((c) => `${c.ar} ${c.en}`)].join(' ')
      );
      const info = insertProduct.run({
        sku: p.sku,
        nameAr: p.nameAr,
        nameEn: p.nameEn,
        categoryAr: p.categoryAr,
        descriptionAr: p.descriptionAr,
        pricePiastres: p.priceEgp * 100,
        searchText,
      });
      const productId = Number(info.lastInsertRowid);
      productCount++;

      for (const size of p.sizes) {
        for (const color of p.colors) {
          const stockQty = stockFor(p.sku, size, color.ar);
          insertVariant.run({
            productId,
            size,
            colorAr: color.ar,
            colorEn: color.en,
            stockQty,
            barcode: `${p.sku}-${size}-${color.en}`.toUpperCase(),
          });
          variantCount++;
        }
      }
    }

    for (const h of HOURS) insertHours.run(h);
  });

  run();
  return { products: productCount, variants: variantCount };
}

export function ensureSeeded(db: Db): { seeded: boolean } {
  if (isSeeded(db)) return { seeded: false };
  seed(db);
  return { seeded: true };
}

export { SHOP };
