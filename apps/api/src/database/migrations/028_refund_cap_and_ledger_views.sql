-- Defense in depth for refunds, read-only reconciliation views and report indexes.
-- Compatibility: nothing here rewrites or validates existing rows. The refund trigger applies to new
-- or changed refunds only; the views report existing discrepancies for manual reconciliation.

-- A refund must reference a COMPLETED payment and the shop's cumulative refunds may not exceed it.
-- The payment row is locked so concurrent refunds on the same payment serialize here even if the
-- caller did not lock it.
CREATE FUNCTION enforce_refund_within_payment() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  paid NUMERIC(12,2);
  payment_status VARCHAR(30);
  already_refunded NUMERIC(12,2);
BEGIN
  SELECT amount, status INTO paid, payment_status
  FROM payments WHERE shop_id = NEW.shop_id AND payment_id = NEW.payment_id FOR UPDATE;
  IF payment_status IS DISTINCT FROM 'COMPLETED' THEN
    RAISE EXCEPTION 'Refund requires a completed payment' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(SUM(amount), 0) INTO already_refunded
  FROM refunds
  WHERE shop_id = NEW.shop_id AND payment_id = NEW.payment_id AND refund_id IS DISTINCT FROM NEW.refund_id;
  IF already_refunded + NEW.amount > paid THEN
    RAISE EXCEPTION 'Refunds cannot exceed the captured payment' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER refunds_within_payment BEFORE INSERT OR UPDATE OF amount, payment_id ON refunds
  FOR EACH ROW EXECUTE FUNCTION enforce_refund_within_payment();

-- Batches whose remaining quantity differs from the sum of their stock movements. Expected to be empty.
CREATE VIEW batch_ledger_discrepancies AS
SELECT b.shop_id, b.batch_id, b.quantity_received, b.quantity_remaining,
  COALESCE(SUM(m.quantity_change), 0) AS ledger_balance
FROM ingredient_batches b
LEFT JOIN stock_movements m ON m.shop_id = b.shop_id AND m.batch_id = b.batch_id
GROUP BY b.shop_id, b.batch_id
HAVING b.quantity_remaining <> COALESCE(SUM(m.quantity_change), 0);

-- Orders whose subtotal differs from the sum of their line totals. Expected to be empty.
CREATE VIEW order_total_discrepancies AS
SELECT o.shop_id, o.order_id, o.subtotal, COALESCE(SUM(i.line_total), 0) AS items_total
FROM orders o
LEFT JOIN order_items i ON i.shop_id = o.shop_id AND i.order_id = o.order_id
GROUP BY o.shop_id, o.order_id
HAVING o.subtotal <> COALESCE(SUM(i.line_total), 0);

-- Sales reporting filters served and cancelled orders by shop and timestamp.
CREATE INDEX orders_shop_served_at ON orders (shop_id, served_at) WHERE status = 'SERVED';
CREATE INDEX orders_shop_cancelled_at ON orders (shop_id, cancelled_at) WHERE status = 'CANCELLED';
