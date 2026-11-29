DROP INDEX one_open_attendance_per_user;
CREATE UNIQUE INDEX one_open_attendance_per_shop_member ON attendance(shop_id,user_id) WHERE time_out IS NULL;
ALTER TABLE shops
  ADD COLUMN expiry_warning_days INTEGER NOT NULL DEFAULT 5 CHECK (expiry_warning_days BETWEEN 0 AND 365),
  ADD COLUMN order_delay_minutes INTEGER NOT NULL DEFAULT 10 CHECK (order_delay_minutes BETWEEN 1 AND 1440);
