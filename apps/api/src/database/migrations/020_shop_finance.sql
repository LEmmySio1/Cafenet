CREATE TABLE shop_expenses (
  expense_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id BIGINT NOT NULL REFERENCES shops,
  recorded_by BIGINT NOT NULL,
  incurred_on DATE NOT NULL,
  description TEXT NOT NULL CHECK (length(trim(description))>0),
  amount NUMERIC(12,2) NOT NULL CHECK (amount>0),
  paid_from_drawer BOOLEAN NOT NULL,
  attendance_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(shop_id,recorded_by) REFERENCES shop_memberships(shop_id,user_id),
  CHECK (paid_from_drawer=(attendance_id IS NOT NULL))
);
ALTER TABLE attendance ADD CONSTRAINT attendance_shop_record UNIQUE(shop_id,attendance_id);
ALTER TABLE shop_expenses ADD FOREIGN KEY(shop_id,attendance_id) REFERENCES attendance(shop_id,attendance_id);
CREATE TABLE shift_reconciliations (
  shop_id BIGINT NOT NULL REFERENCES shops,
  attendance_id BIGINT NOT NULL,
  recorded_by BIGINT NOT NULL,
  opening_amount NUMERIC(12,2) NOT NULL CHECK(opening_amount>=0),
  expected_amount NUMERIC(14,2) NOT NULL,
  counted_amount NUMERIC(12,2) NOT NULL CHECK(counted_amount>=0),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(shop_id,attendance_id),
  FOREIGN KEY(shop_id,attendance_id) REFERENCES attendance(shop_id,attendance_id),
  FOREIGN KEY(shop_id,recorded_by) REFERENCES shop_memberships(shop_id,user_id)
);
CREATE TABLE saved_sales_reports (
  report_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  shop_id BIGINT NOT NULL REFERENCES shops,
  created_by BIGINT NOT NULL,
  name VARCHAR(150) NOT NULL CHECK (length(trim(name))>0),
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL CHECK(ends_on>=starts_on),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(shop_id,created_by) REFERENCES shop_memberships(shop_id,user_id)
);
