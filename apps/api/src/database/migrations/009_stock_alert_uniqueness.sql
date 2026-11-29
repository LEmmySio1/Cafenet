CREATE UNIQUE INDEX open_stock_alert_per_scope ON notifications (shop_id, type, ingredient_id, batch_id)
 NULLS NOT DISTINCT WHERE resolved_at IS NULL AND type IN ('LOW_STOCK','OUT_OF_STOCK','EXPIRING','EXPIRED');
