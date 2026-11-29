-- Requires empty operational tables; existing business data needs a separate reviewed backfill.
-- Global accounts and reference data remain unchanged. Authorization still belongs in the API.
BEGIN;

ALTER TABLE ingredients
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT ingredients_shop_id_key UNIQUE (shop_id, ingredient_id);
ALTER TABLE suppliers
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT suppliers_shop_id_key UNIQUE (shop_id, supplier_id);
ALTER TABLE restocks
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT restocks_shop_id_key UNIQUE (shop_id, restock_id);
ALTER TABLE drinks
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT drinks_shop_id_key UNIQUE (shop_id, drink_id);
ALTER TABLE orders
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT orders_shop_id_key UNIQUE (shop_id, order_id);
ALTER TABLE stock_movements
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id);
ALTER TABLE attendance
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id);
ALTER TABLE schedules
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT schedules_shop_id_key UNIQUE (shop_id, schedule_id);
ALTER TABLE restock_requests
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT restock_requests_shop_id_key UNIQUE (shop_id, request_id);
ALTER TABLE notifications
 ADD COLUMN shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 ADD CONSTRAINT notifications_shop_id_key UNIQUE (shop_id, notification_id);
ALTER TABLE restock_items
 ADD COLUMN shop_id BIGINT NOT NULL,
 ADD CONSTRAINT restock_items_shop_id_key UNIQUE (shop_id, restock_item_id);
ALTER TABLE ingredient_batches
 ADD COLUMN shop_id BIGINT NOT NULL,
 ADD CONSTRAINT ingredient_batches_shop_id_key UNIQUE (shop_id, batch_id);
ALTER TABLE drink_variants
 ADD COLUMN shop_id BIGINT NOT NULL,
 ADD CONSTRAINT drink_variants_shop_id_key UNIQUE (shop_id, variant_id);
ALTER TABLE recipe_items
 ADD COLUMN shop_id BIGINT NOT NULL;
ALTER TABLE order_items
 ADD COLUMN shop_id BIGINT NOT NULL,
 ADD CONSTRAINT order_items_shop_id_key UNIQUE (shop_id, order_item_id);
ALTER TABLE payments
 ADD COLUMN shop_id BIGINT NOT NULL,
 ADD CONSTRAINT payments_shop_id_key UNIQUE (shop_id, payment_id);
ALTER TABLE refunds
 ADD COLUMN shop_id BIGINT NOT NULL;
ALTER TABLE order_status_history
 ADD COLUMN shop_id BIGINT NOT NULL;
ALTER TABLE schedule_assignments
 ADD COLUMN shop_id BIGINT NOT NULL;
ALTER TABLE restock_request_items
 ADD COLUMN shop_id BIGINT NOT NULL;
ALTER TABLE notification_recipients
 ADD COLUMN shop_id BIGINT NOT NULL;
ALTER TABLE audit_logs ADD COLUMN shop_id BIGINT REFERENCES shops(shop_id);

-- Replace single-column links rather than maintaining duplicate foreign keys.
ALTER TABLE restocks
 DROP CONSTRAINT restocks_supplier_id_fkey,
 ADD CONSTRAINT restocks_shop_supplier_id_fkey
 FOREIGN KEY (shop_id, supplier_id) REFERENCES suppliers(shop_id, supplier_id);
ALTER TABLE restock_items
 DROP CONSTRAINT restock_items_restock_id_fkey,
 ADD CONSTRAINT restock_items_shop_restock_id_fkey
 FOREIGN KEY (shop_id, restock_id) REFERENCES restocks(shop_id, restock_id);
ALTER TABLE restock_items
 DROP CONSTRAINT restock_items_ingredient_id_fkey,
 ADD CONSTRAINT restock_items_shop_ingredient_id_fkey
 FOREIGN KEY (shop_id, ingredient_id) REFERENCES ingredients(shop_id, ingredient_id);
ALTER TABLE ingredient_batches
 DROP CONSTRAINT ingredient_batches_restock_item_id_fkey,
 ADD CONSTRAINT ingredient_batches_shop_restock_item_id_fkey
 FOREIGN KEY (shop_id, restock_item_id) REFERENCES restock_items(shop_id, restock_item_id);
ALTER TABLE drink_variants
 DROP CONSTRAINT drink_variants_drink_id_fkey,
 ADD CONSTRAINT drink_variants_shop_drink_id_fkey
 FOREIGN KEY (shop_id, drink_id) REFERENCES drinks(shop_id, drink_id);
ALTER TABLE recipe_items
 DROP CONSTRAINT recipe_items_variant_id_fkey,
 ADD CONSTRAINT recipe_items_shop_variant_id_fkey
 FOREIGN KEY (shop_id, variant_id) REFERENCES drink_variants(shop_id, variant_id);
ALTER TABLE recipe_items
 DROP CONSTRAINT recipe_items_ingredient_id_fkey,
 ADD CONSTRAINT recipe_items_shop_ingredient_id_fkey
 FOREIGN KEY (shop_id, ingredient_id) REFERENCES ingredients(shop_id, ingredient_id);
ALTER TABLE order_items
 DROP CONSTRAINT order_items_order_id_fkey,
 ADD CONSTRAINT order_items_shop_order_id_fkey
 FOREIGN KEY (shop_id, order_id) REFERENCES orders(shop_id, order_id);
ALTER TABLE order_items
 DROP CONSTRAINT order_items_variant_id_fkey,
 ADD CONSTRAINT order_items_shop_variant_id_fkey
 FOREIGN KEY (shop_id, variant_id) REFERENCES drink_variants(shop_id, variant_id);
ALTER TABLE payments
 DROP CONSTRAINT payments_order_id_fkey,
 ADD CONSTRAINT payments_shop_order_id_fkey
 FOREIGN KEY (shop_id, order_id) REFERENCES orders(shop_id, order_id);
ALTER TABLE refunds
 DROP CONSTRAINT refunds_payment_id_fkey,
 ADD CONSTRAINT refunds_shop_payment_id_fkey
 FOREIGN KEY (shop_id, payment_id) REFERENCES payments(shop_id, payment_id);
ALTER TABLE order_status_history
 DROP CONSTRAINT order_status_history_order_id_fkey,
 ADD CONSTRAINT order_status_history_shop_order_id_fkey
 FOREIGN KEY (shop_id, order_id) REFERENCES orders(shop_id, order_id);
ALTER TABLE stock_movements
 DROP CONSTRAINT stock_movements_batch_id_fkey,
 ADD CONSTRAINT stock_movements_shop_batch_id_fkey
 FOREIGN KEY (shop_id, batch_id) REFERENCES ingredient_batches(shop_id, batch_id);
ALTER TABLE stock_movements
 DROP CONSTRAINT stock_movements_order_item_id_fkey,
 ADD CONSTRAINT stock_movements_shop_order_item_id_fkey
 FOREIGN KEY (shop_id, order_item_id) REFERENCES order_items(shop_id, order_item_id);
ALTER TABLE schedule_assignments
 DROP CONSTRAINT schedule_assignments_schedule_id_fkey,
 ADD CONSTRAINT schedule_assignments_shop_schedule_id_fkey
 FOREIGN KEY (shop_id, schedule_id) REFERENCES schedules(shop_id, schedule_id);
ALTER TABLE restock_request_items
 DROP CONSTRAINT restock_request_items_request_id_fkey,
 ADD CONSTRAINT restock_request_items_shop_request_id_fkey
 FOREIGN KEY (shop_id, request_id) REFERENCES restock_requests(shop_id, request_id);
ALTER TABLE restock_request_items
 DROP CONSTRAINT restock_request_items_ingredient_id_fkey,
 ADD CONSTRAINT restock_request_items_shop_ingredient_id_fkey
 FOREIGN KEY (shop_id, ingredient_id) REFERENCES ingredients(shop_id, ingredient_id);
ALTER TABLE notifications
 DROP CONSTRAINT notifications_ingredient_id_fkey,
 ADD CONSTRAINT notifications_shop_ingredient_id_fkey
 FOREIGN KEY (shop_id, ingredient_id) REFERENCES ingredients(shop_id, ingredient_id);
ALTER TABLE notifications
 DROP CONSTRAINT notifications_batch_id_fkey,
 ADD CONSTRAINT notifications_shop_batch_id_fkey
 FOREIGN KEY (shop_id, batch_id) REFERENCES ingredient_batches(shop_id, batch_id);
ALTER TABLE notification_recipients
 DROP CONSTRAINT notification_recipients_notification_id_fkey,
 ADD CONSTRAINT notification_recipients_shop_notification_id_fkey
 FOREIGN KEY (shop_id, notification_id) REFERENCES notifications(shop_id, notification_id);

ALTER TABLE ingredients
 DROP CONSTRAINT ingredients_name_key,
 ADD CONSTRAINT ingredients_shop_name_key UNIQUE (shop_id, name);
ALTER TABLE drinks
 DROP CONSTRAINT drinks_name_key,
 ADD CONSTRAINT drinks_shop_name_key UNIQUE (shop_id, name);
ALTER TABLE orders
 DROP CONSTRAINT orders_order_number_key,
 ADD CONSTRAINT orders_shop_order_number_key UNIQUE (shop_id, order_number);

CREATE INDEX orders_shop_created ON orders(shop_id, created_at);
CREATE INDEX movements_shop_created ON stock_movements(shop_id, created_at);
CREATE INDEX ingredients_shop_active ON ingredients(shop_id, is_active);
CREATE INDEX drinks_shop_active ON drinks(shop_id, is_active);
CREATE INDEX restock_requests_shop_status ON restock_requests(shop_id, status);

COMMIT;

