ALTER TABLE stock_waste_operations RENAME TO stock_operations;

ALTER TABLE stock_operations
  ADD COLUMN kind TEXT NOT NULL DEFAULT 'WASTE' CHECK (kind IN ('WASTE', 'ADJUSTMENT', 'RESTOCK')),
  ADD COLUMN restock_id BIGINT CHECK (restock_id IS NULL OR kind = 'RESTOCK'),
  ADD FOREIGN KEY (shop_id, restock_id) REFERENCES restocks (shop_id, restock_id),
  DROP CONSTRAINT stock_waste_operations_pkey,
  ADD PRIMARY KEY (shop_id, user_id, operation_id, kind);
