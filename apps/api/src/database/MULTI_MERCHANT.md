# Multi-merchant foundation

Run `pnpm --filter @coffee-inventory/api db:check` to check the backend DATABASE_URL without printing credentials. A 28P01 error means the login in apps/api/.env is wrong; fix it locally. Do not paste passwords into logs or documentation.

003_multi_merchant_foundation.sql is required by sign-in: `GET /me` reads shop_memberships and platform_administrators. It was verified on a disposable PostgreSQL 16 database together with 001 and 002. On 23 November 2026 001–003 were applied to a new local QA database (coffee_inventory_qa, PostgreSQL 18); the original manually created coffee_inventory database is untouched and still needs a verified baseline before it can adopt the migration ledger. It adds shops, shop_memberships, platform_administrators, shop_invitations, shop_reviews, shop_page_versions and shop_publications. Units remain shared reference data. Existing global roles and authentication remain compatible with the original application; they do not confer shop permissions or platform privileges.

Membership roles: OWNER, MANAGER, EMPLOYEE. Platform administrators are explicitly provisioned separately. Create a shop and its first active owner in one transaction. Ownership transfers/removal must lock the shop and preserve at least one active owner. Invitations may not grant ownership; verify intended email, inviter's current permissions, expiry and single-use status when accepting. Hash invitation tokens, never store raw tokens.

Review and status changes must occur together and require an active platform administrator. Page versions represent snapshots: application code must prohibit editing published versions and validate settings keys, colors, image references, template names and sizes. Publishing requires an active shop and authorized owner; public reads must also check shop status. Absence of shop_publications means unpublished. Historical versions are retained. JSONB alone does not sanitize HTML or enforce a publication policy.

## Operational shop scoping

Migration 004 adds required shop_id to ingredients, suppliers, restocks, drinks, orders, stock_movements, attendance, schedules, restock_requests and notifications, plus their eleven child tables. Composite foreign keys replace the single-column operational links, enforcing the same shop on both recipe links, restock suppliers and ingredients, order variants, movement batches and order items, and notification ingredients and batches. Child shop IDs are validated through their required parents. audit_logs has optional shop_id; NULL identifies a platform-level action.

Ingredient names, drink names and order numbers are unique per shop. Their existing case-sensitive behavior is preserved; 001 has no case-insensitive indexes for these names. The global case-insensitive user email index is unchanged. Indexes support shop/date queries for orders and movements, shop/activity queries for ingredients and drinks, and shop/status queries for restock requests.

Accounts, sessions, roles, units and tables introduced in 003 are unchanged. User references still identify global accounts; services must verify memberships and permissions. Composite foreign keys prevent mixed-shop relationships but do not restrict SELECT access. Every private request, job, export and file operation still needs shop filtering and the existing permission checks.

The unused inventory_balances view still exposes no shop_id and uses Manila expiry dates. Before using it for a business endpoint, expose shop scope or query scoped tables directly and use the shop timezone. Migration 007 enforces one open attendance record per user per shop and stores the shop’s expiry-warning and order-delay thresholds.

## Applying to an existing database

004 requires empty operational tables, as assumed by Prompt 1. It adds NOT NULL columns directly without a default shop or seed records. If operational records already exist, stop and plan a verified shop mapping/backfill before applying it; do not delete retained data to satisfy the prerequisite. Existing accounts and shops alone do not prevent this migration.

QA baseline for coffee_inventory_qa: migration 003 originally recorded SHA-256 15e0e49d4ccc808662a05c532367c0d2b1d1d18c112ed958568a66ed1fc8c5da at 2026-11-23T01:01:26.580Z. The original file was unavailable. The public schema dump, including owners and grants, matched a new 001–003 reference byte for byte (dump SHA-256 cdd828e76cde5afe15b988c4e22dbd5f141594a0b4f1c55c231cb94950f4aa6b). The ledger accepted 381d670267f17a7f7a58dd89e358209779c0e0cd0c1a6e92a5af802b6634c061 while retaining the original timestamp. The runner then applied 004 and verification found 21 required operational shop IDs and 20 validated composite foreign keys. This reconciliation applies only to that QA database. For a manually created schema, compare it with the migration files and establish a verified baseline before using the runner. Never blindly rerun 001 over existing tables.

## Validation status

Migrations 001–004 and an unchanged second migration-run passed on a disposable PostgreSQL database. db:check passed there. Integration checks rejected all 20 cross-shop operational foreign-key links and missing or invalid shop IDs on all 21 operational tables, allowed matching ingredient/drink names and order numbers in different shops, rejected same-shop duplicates, and verified nullable platform audit scope. Test records were rolled back and disposable databases were dropped.

The repeatable short recipe/ingredient check is [verify-shop-scoping.sql](verify-shop-scoping.sql); execution instructions are in the [database README](README.md). Membership authorization, owner retention, stock transactions and publication policies remain service responsibilities and are not proven by these migration checks.
