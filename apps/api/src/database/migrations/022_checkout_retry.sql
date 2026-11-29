ALTER TABLE orders ADD COLUMN checkout_key uuid, ADD COLUMN checkout_hash text;
CREATE UNIQUE INDEX orders_checkout_retry ON orders(shop_id,created_by_user_id,checkout_key) WHERE checkout_key IS NOT NULL;
