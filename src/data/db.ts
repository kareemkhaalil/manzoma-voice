import fs from 'node:fs';
import path from 'node:path';
import { Database } from 'node-sqlite3-wasm';
import { normalizeArabic } from './arabic';
import { HOURS, PRODUCTS, SHOP, stockFor } from './seed/shop';

/**
 * SQLite via WebAssembly.
 *
 * Deliberately not better-sqlite3: that is a native module, and on a machine
 * without a C++ toolchain `npm install` fails the moment no prebuilt binary
 * exists for the installed Node version. node-sqlite3-wasm is the same SQLite
 * (3.55) compiled to WASM with a file-system VFS, so it installs on Windows,
 * macOS and Linux with no compiler at all.
 *
 * The cost is that nothing here is garbage collected: statements must be
 * finalized and the database must be closed. The convenience methods
 * (db.run / db.get / db.all) prepare, execute and finalize in one go, so this
 * file uses those and never holds a statement open.
 */
export type Db = Database;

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
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (dir && dir !== '.' && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }

  const schema = fs.readFileSync(schemaPath(), 'utf8');

  // First-run insurance: on a fresh clone the data/ directory may be missing or
  // half-created (Windows is especially fussy about this), and the WASM VFS then
  // fails with SQLITE_CANTOPEN — "unable to open database file". Create the
  // directory and try once more before giving up.
  const attempt = (): Db => {
    const db = new Database(dbPath);
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(schema);
    return db;
  };

  try {
    return attempt();
  } catch (err) {
    if (dbPath === ':memory:') throw err;
    const dir = path.dirname(dbPath);
    if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
    return attempt();
  }
}

export function isSeeded(db: Db): boolean {
  const row = db.get('SELECT COUNT(*) AS n FROM products') as { n: number } | null;
  return (row?.n ?? 0) > 0;
}

/**
 * Runs fn inside a transaction. BEGIN/COMMIT/ROLLBACK by hand because this
 * driver has no transaction helper — and because an order that fails half way
 * through must leave nothing behind.
 */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // A failed rollback must not hide the original error.
    }
    throw err;
  }
}

/** Idempotent: wipes the catalogue tables and rewrites them. Orders are kept. */
export function seed(db: Db): { products: number; variants: number } {
  let productCount = 0;
  let variantCount = 0;

  tx(db, () => {
    db.exec('DELETE FROM order_items');
    db.exec('DELETE FROM orders');
    db.exec('DELETE FROM variants');
    db.exec('DELETE FROM products');
    db.exec('DELETE FROM shop_hours');

    for (const p of PRODUCTS) {
      const searchText = normalizeArabic(
        [p.nameAr, p.nameEn, p.categoryAr, p.descriptionAr, ...p.colors.map((c) => `${c.ar} ${c.en}`)].join(' ')
      );
      const info = db.run(
        `INSERT INTO products (sku, name_ar, name_en, category_ar, description_ar, price_piastres, search_text)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [p.sku, p.nameAr, p.nameEn, p.categoryAr, p.descriptionAr, p.priceEgp * 100, searchText]
      );
      const productId = Number(info.lastInsertRowid);
      productCount++;

      for (const size of p.sizes) {
        for (const color of p.colors) {
          db.run(
            `INSERT INTO variants (product_id, size, color_ar, color_en, stock_qty, barcode)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [productId, size, color.ar, color.en, stockFor(p.sku, size, color.ar), `${p.sku}-${size}-${color.en}`.toUpperCase()]
          );
          variantCount++;
        }
      }
    }

    for (const h of HOURS) {
      db.run(
        `INSERT OR REPLACE INTO shop_hours (day_of_week, opens, closes, is_closed, note_ar)
         VALUES (?, ?, ?, ?, ?)`,
        [h.dayOfWeek, h.opens, h.closes, h.isClosed, h.noteAr]
      );
    }
  });

  return { products: productCount, variants: variantCount };
}

export function ensureSeeded(db: Db): { seeded: boolean } {
  if (isSeeded(db)) return { seeded: false };
  seed(db);
  return { seeded: true };
}

export { SHOP };
