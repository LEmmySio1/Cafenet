BEGIN;

ALTER TABLE order_status_history
 ADD COLUMN stock_disposition JSONB,
 ADD CONSTRAINT order_cancellation_disposition_check CHECK (
   stock_disposition IS NULL OR (new_status = 'CANCELLED' AND jsonb_typeof(stock_disposition) = 'array')
 );

COMMIT;
