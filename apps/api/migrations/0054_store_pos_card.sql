-- 0054_store_pos_card.sql — in-person card payments (buyer scans a QR code).
--
-- 0053's CHECK allowed only cash and check. The column is re-made without it.
ALTER TABLE store_order ADD COLUMN pm TEXT;
UPDATE store_order SET pm = payment_method;
ALTER TABLE store_order DROP COLUMN payment_method;
ALTER TABLE store_order RENAME COLUMN pm TO payment_method;
-- The Stripe page a pending card sale's QR code opens.
ALTER TABLE store_order ADD COLUMN pos_checkout_url TEXT;
