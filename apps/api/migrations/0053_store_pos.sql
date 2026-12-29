-- 0053_store_pos.sql — sales rung up in person by an admin or a listed seller.
ALTER TABLE store_order ADD COLUMN channel TEXT NOT NULL DEFAULT 'online'
  CHECK (channel IN ('online','pos'));
ALTER TABLE store_order ADD COLUMN payment_method TEXT CHECK (payment_method IN ('cash','check'));
ALTER TABLE store_order ADD COLUMN sold_by TEXT REFERENCES user(id);
ALTER TABLE store_order ADD COLUMN voided_at TEXT;
-- One per tap of the Charge button, so a double tap records one sale.
ALTER TABLE store_order ADD COLUMN client_key TEXT;
CREATE UNIQUE INDEX idx_store_order_client_key ON store_order (client_key);
