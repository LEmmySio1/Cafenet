-- Optional same-origin menu artwork. Existing drinks remain valid without an image.
-- QA records and image files are loaded separately, never by schema migration.
ALTER TABLE drinks ADD COLUMN image_path TEXT
  CHECK (image_path IS NULL OR image_path ~ '^/drink-images/[a-z0-9][a-z0-9_-]{0,119}\.(jpg|jpeg|png|webp|avif)$');
