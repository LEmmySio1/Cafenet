CREATE TABLE stock_waste_operations (
  shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
  user_id BIGINT NOT NULL REFERENCES users(user_id),
  operation_id UUID NOT NULL,
  input_hash TEXT NOT NULL CHECK (input_hash ~ '^[a-f0-9]{64}$'),
  PRIMARY KEY (shop_id, user_id, operation_id)
);
