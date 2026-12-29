-- 0051_store_stock.sql — on-hand products: things the PTO already holds and
-- sends home, sold beside the Printful print-on-demand catalog.
--
-- A 'stock' product has no Printful twin. printful_sync_product_id is NOT NULL
-- UNIQUE and SQLite cannot drop that without rebuilding the table, so such a row
-- carries the sentinel 'stock:<id>' there.
ALTER TABLE store_product ADD COLUMN kind TEXT NOT NULL DEFAULT 'printful'
  CHECK (kind IN ('printful','stock'));

-- The R2 object behind image_url, so a replaced picture can be deleted.
ALTER TABLE store_product ADD COLUMN image_key TEXT;

-- One row per on-hand variant. A NULL quantity is not counted (pre-orders, made
-- in bulk later). The CHECK is what stops overselling: checkout subtracts in the
-- same batch that inserts the order, and going below zero rolls both back.
CREATE TABLE store_stock (
  variant_id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES store_product(id),
  quantity   INTEGER CHECK (quantity IS NULL OR quantity >= 0),
  updated_at TEXT NOT NULL
);

-- What an unpaid order is holding. Returned to stock if the order is abandoned.
CREATE TABLE store_reservation (
  order_id   TEXT NOT NULL REFERENCES store_order(id),
  variant_id TEXT NOT NULL,
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, variant_id)
);

-- student_* are typed at checkout, never read from `person` (invariant 26).
ALTER TABLE store_order ADD COLUMN needs_printful INTEGER NOT NULL DEFAULT 1;
ALTER TABLE store_order ADD COLUMN has_handout INTEGER NOT NULL DEFAULT 0;
ALTER TABLE store_order ADD COLUMN student_name TEXT;
ALTER TABLE store_order ADD COLUMN student_teacher TEXT;
ALTER TABLE store_order ADD COLUMN handed_out_at TEXT;
