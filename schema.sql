-- Manzoma Voice: the minimum shop data the phone agent needs.
-- Money is stored as INTEGER piastres (1 EGP = 100 piastres), never as a float.

CREATE TABLE IF NOT EXISTS products (
  id              INTEGER PRIMARY KEY,
  sku             TEXT    NOT NULL UNIQUE,
  name_ar         TEXT    NOT NULL,
  name_en         TEXT    NOT NULL,
  category_ar     TEXT    NOT NULL,
  description_ar  TEXT    NOT NULL,
  price_piastres  INTEGER NOT NULL,
  search_text     TEXT    NOT NULL          -- Arabic-normalised, for LIKE search
);

CREATE TABLE IF NOT EXISTS variants (
  id          INTEGER PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size        TEXT    NOT NULL,
  color_ar    TEXT    NOT NULL,
  color_en    TEXT    NOT NULL,
  stock_qty   INTEGER NOT NULL CHECK (stock_qty >= 0),
  barcode     TEXT    NOT NULL UNIQUE,
  UNIQUE (product_id, size, color_ar)
);

CREATE TABLE IF NOT EXISTS shop_hours (
  day_of_week INTEGER PRIMARY KEY,          -- 0 = Sunday ... 6 = Saturday
  opens       TEXT    NOT NULL,             -- 'HH:MM' local Cairo time
  closes      TEXT    NOT NULL,
  is_closed   INTEGER NOT NULL DEFAULT 0,
  note_ar     TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  id              INTEGER PRIMARY KEY,
  order_number    TEXT    NOT NULL UNIQUE,  -- MNZ-000123, said out loud to the caller
  created_at      TEXT    NOT NULL,
  call_sid        TEXT,
  customer_name   TEXT,
  customer_phone  TEXT,
  fulfillment     TEXT    NOT NULL,         -- pickup | delivery
  status          TEXT    NOT NULL,         -- reserved | confirmed | cancelled
  total_piastres  INTEGER NOT NULL,
  notes_ar        TEXT
);

CREATE TABLE IF NOT EXISTS order_items (
  id                  INTEGER PRIMARY KEY,
  order_id            INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id          INTEGER NOT NULL REFERENCES variants(id),
  qty                 INTEGER NOT NULL CHECK (qty > 0),
  unit_price_piastres INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS calls (
  id          INTEGER PRIMARY KEY,
  call_sid    TEXT UNIQUE,
  started_at  TEXT NOT NULL,
  ended_at    TEXT,
  from_number TEXT,
  turns       INTEGER NOT NULL DEFAULT 0,
  outcome     TEXT
);

CREATE INDEX IF NOT EXISTS idx_variants_product ON variants(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
