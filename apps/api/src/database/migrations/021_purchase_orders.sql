CREATE TABLE purchase_orders (
  purchase_order_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id BIGINT NOT NULL REFERENCES shops,
  supplier_id BIGINT NOT NULL,
  created_by BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ,
  closing_reason TEXT,
  UNIQUE(shop_id,purchase_order_id),
  FOREIGN KEY(shop_id,supplier_id) REFERENCES suppliers(shop_id,supplier_id),
  FOREIGN KEY(shop_id,created_by) REFERENCES shop_memberships(shop_id,user_id),
  CHECK ((closed_at IS NULL)=(closing_reason IS NULL))
);
CREATE TABLE purchase_order_lines (
  shop_id BIGINT NOT NULL,
  purchase_order_id BIGINT NOT NULL,
  ingredient_id BIGINT NOT NULL,
  ordered NUMERIC(14,3) NOT NULL CHECK(ordered>0),
  PRIMARY KEY(shop_id,purchase_order_id,ingredient_id),
  FOREIGN KEY(shop_id,purchase_order_id) REFERENCES purchase_orders(shop_id,purchase_order_id),
  FOREIGN KEY(shop_id,ingredient_id) REFERENCES ingredients(shop_id,ingredient_id)
);
ALTER TABLE restocks ADD COLUMN purchase_order_id BIGINT,
  ADD FOREIGN KEY(shop_id,purchase_order_id) REFERENCES purchase_orders(shop_id,purchase_order_id);
CREATE INDEX restocks_purchase_order ON restocks(shop_id,purchase_order_id) WHERE purchase_order_id IS NOT NULL;
