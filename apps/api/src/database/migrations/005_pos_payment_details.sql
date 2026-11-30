BEGIN;

ALTER TABLE payments DROP CONSTRAINT payments_amount_check;
ALTER TABLE payments
 ADD CONSTRAINT payments_amount_check CHECK (amount >= 0),
 ADD COLUMN amount_tendered NUMERIC(12,2),
 ADD COLUMN change_amount NUMERIC(12,2),
 ADD CONSTRAINT payments_tendered_check CHECK (
   (amount_tendered IS NULL AND change_amount IS NULL)
   OR (amount_tendered IS NOT NULL AND change_amount IS NOT NULL
       AND payment_method = 'CASH' AND change_amount >= 0
       AND amount_tendered = amount + change_amount)
 );

COMMIT;
