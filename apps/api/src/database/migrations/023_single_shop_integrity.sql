-- Existing orders may predate checkout retry and have neither value.
ALTER TABLE orders ADD CONSTRAINT orders_checkout_identity_check
  CHECK ((checkout_key IS NULL AND checkout_hash IS NULL) OR
         (checkout_key IS NOT NULL AND checkout_hash IS NOT NULL AND checkout_hash ~ '^[0-9a-f]{64}$'));

-- Ownership transfer demotes the current owner before promoting the successor in one transaction.
CREATE UNIQUE INDEX shop_one_active_owner ON shop_memberships (shop_id)
  WHERE role = 'OWNER' AND status = 'ACTIVE';