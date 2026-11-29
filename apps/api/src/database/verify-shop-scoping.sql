-- Run only on a disposable database after migrations 001-004.
-- Temporary test records are rolled back, including on a failed assertion.
BEGIN;
DO $$
DECLARE
 actor BIGINT;
 shop_a BIGINT;
 shop_b BIGINT;
 ingredient_a BIGINT;
 ingredient_b BIGINT;
 drink_a BIGINT;
 variant_a BIGINT;
 unit BIGINT;
 suffix TEXT := REPLACE(gen_random_uuid()::TEXT, '-', '');
BEGIN
 SELECT unit_id INTO STRICT unit FROM units ORDER BY unit_id LIMIT 1;
 INSERT INTO users (role_id, first_name, last_name, email, password_hash, is_active)
 SELECT role_id, suffix, suffix, suffix || '@example.invalid', '!', FALSE
 FROM roles WHERE code = 'EMPLOYEE' RETURNING user_id INTO STRICT actor;
 INSERT INTO shops (name, slug, created_by_user_id)
 VALUES (suffix, 'a-' || suffix, actor) RETURNING shop_id INTO shop_a;
 INSERT INTO shops (name, slug, created_by_user_id)
 VALUES (suffix, 'b-' || suffix, actor) RETURNING shop_id INTO shop_b;
 INSERT INTO ingredients (shop_id, unit_id, name)
 VALUES (shop_a, unit, 'Whole milk') RETURNING ingredient_id INTO ingredient_a;
 INSERT INTO ingredients (shop_id, unit_id, name)
 VALUES (shop_b, unit, 'Whole milk') RETURNING ingredient_id INTO ingredient_b;
 BEGIN
  INSERT INTO ingredients (shop_id, unit_id, name) VALUES (shop_a, unit, 'Whole milk');
  RAISE EXCEPTION 'Same-shop duplicate ingredient was accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 INSERT INTO drinks (shop_id, name, category) VALUES (shop_a, suffix, suffix)
 RETURNING drink_id INTO drink_a;
 INSERT INTO drink_variants (shop_id, drink_id, name, selling_price, is_active)
 VALUES (shop_a, drink_a, suffix, 0, FALSE) RETURNING variant_id INTO variant_a;
 INSERT INTO recipe_items (shop_id, variant_id, ingredient_id, quantity_required)
 VALUES (shop_a, variant_a, ingredient_a, 1);
 BEGIN
  INSERT INTO recipe_items (shop_id, variant_id, ingredient_id, quantity_required)
  VALUES (shop_a, variant_a, ingredient_b, 1);
  RAISE EXCEPTION 'Cross-shop ingredient was accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 BEGIN
  INSERT INTO recipe_items (shop_id, variant_id, ingredient_id, quantity_required)
  VALUES (shop_b, variant_a, ingredient_b, 1);
  RAISE EXCEPTION 'Cross-shop variant was accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL;
 END;
 RAISE NOTICE 'PASS: per-shop ingredient uniqueness and both cross-shop recipe links';
END;
$$;
ROLLBACK;
