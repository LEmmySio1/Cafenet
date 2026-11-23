-- Multi-merchant foundation only. Existing operational tables remain single-shop.
-- Do not expose multi-shop operations before tenant scoping and authorization are implemented.
BEGIN;
CREATE TABLE platform_administrators (
 user_id BIGINT PRIMARY KEY REFERENCES users(user_id),
 granted_by_user_id BIGINT REFERENCES users(user_id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 is_active BOOLEAN NOT NULL DEFAULT TRUE
);
-- No existing SUPER_ADMIN is automatically granted platform access.
CREATE TABLE shops (
 shop_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 name VARCHAR(150) NOT NULL,
 slug VARCHAR(100) NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 created_by_user_id BIGINT NOT NULL REFERENCES users(user_id),
 status VARCHAR(30) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PENDING_REVIEW','CHANGES_REQUESTED','ACTIVE','SUSPENDED','CLOSED')),
 description TEXT,
 contact_email VARCHAR(255), phone VARCHAR(30), address TEXT,
 timezone VARCHAR(100) NOT NULL DEFAULT 'Asia/Manila',
 currency CHAR(3) NOT NULL DEFAULT 'PHP' CHECK (currency ~ '^[A-Z]{3}$'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE shop_memberships (
 membership_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 user_id BIGINT NOT NULL REFERENCES users(user_id),
 role VARCHAR(20) NOT NULL CHECK (role IN ('OWNER','MANAGER','EMPLOYEE')),
 status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISABLED')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE (shop_id, user_id), UNIQUE (shop_id, membership_id)
);
CREATE INDEX shop_memberships_user ON shop_memberships(user_id, status);
CREATE TABLE shop_invitations (
 invitation_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 email VARCHAR(255) NOT NULL CHECK (email = LOWER(TRIM(email))),
 role VARCHAR(20) NOT NULL CHECK (role IN ('MANAGER','EMPLOYEE')),
 token_hash CHAR(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
 invited_by_membership_id BIGINT NOT NULL,
 FOREIGN KEY (shop_id, invited_by_membership_id) REFERENCES shop_memberships(shop_id, membership_id),
 status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','EXPIRED','REVOKED')),
 accepted_by_user_id BIGINT REFERENCES users(user_id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at),
 accepted_at TIMESTAMPTZ,
 CHECK (status <> 'ACCEPTED' OR (accepted_by_user_id IS NOT NULL AND accepted_at IS NOT NULL))
);
CREATE INDEX shop_invitations_lookup ON shop_invitations(shop_id,email,status);
CREATE TABLE shop_reviews (
 review_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 reviewer_user_id BIGINT NOT NULL REFERENCES platform_administrators(user_id),
 decision VARCHAR(30) NOT NULL CHECK (decision IN ('APPROVED','CHANGES_REQUESTED','SUSPENDED','REACTIVATED')),
 reason TEXT NOT NULL CHECK (LENGTH(TRIM(reason)) > 0),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX shop_reviews_history ON shop_reviews(shop_id,created_at);
CREATE TABLE shop_page_versions (
 page_version_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 shop_id BIGINT NOT NULL REFERENCES shops(shop_id),
 created_by_membership_id BIGINT NOT NULL,
 FOREIGN KEY (shop_id,created_by_membership_id) REFERENCES shop_memberships(shop_id,membership_id),
 template_code VARCHAR(50) NOT NULL DEFAULT 'standard',
 settings JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE (shop_id,page_version_id)
);
CREATE TABLE shop_publications (
 shop_id BIGINT PRIMARY KEY REFERENCES shops(shop_id),
 page_version_id BIGINT NOT NULL,
 FOREIGN KEY (shop_id,page_version_id) REFERENCES shop_page_versions(shop_id,page_version_id),
 published_by_membership_id BIGINT NOT NULL,
 FOREIGN KEY (shop_id,published_by_membership_id) REFERENCES shop_memberships(shop_id,membership_id),
 published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TRIGGER shops_updated BEFORE UPDATE ON shops FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER memberships_updated BEFORE UPDATE ON shop_memberships FOR EACH ROW EXECUTE FUNCTION set_updated_at();
COMMIT;
