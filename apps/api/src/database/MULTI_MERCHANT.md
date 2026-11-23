# Multi-merchant foundation

Run `pnpm --filter @coffee-inventory/api db:check` to check the backend DATABASE_URL without printing credentials. A 28P01 error means the login in apps/api/.env is wrong; fix it locally. Do not paste passwords into logs or documentation.

003_multi_merchant_foundation.sql is required by sign-in: `GET /me` reads shop_memberships and platform_administrators. It was verified on a disposable PostgreSQL 16 database together with 001 and 002. On 23 November 2026 001–003 were applied to a new local QA database (coffee_inventory_qa, PostgreSQL 18); the original manually created coffee_inventory database is untouched and still needs a verified baseline before it can adopt the migration ledger. It adds shops, shop_memberships, platform_administrators, shop_invitations, shop_reviews, shop_page_versions and shop_publications. Units remain shared reference data. Existing global roles and authentication remain compatible with the original application; they do not confer shop permissions or platform privileges.

Membership roles: OWNER, MANAGER, EMPLOYEE. Platform administrators are explicitly provisioned separately. Create a shop and its first active owner in one transaction. Ownership transfers/removal must lock the shop and preserve at least one active owner. Invitations may not grant ownership; verify intended email, inviter's current permissions, expiry and single-use status when accepting. Hash invitation tokens, never store raw tokens.

Review and status changes must occur together and require an active platform administrator. Page versions represent snapshots: application code must prohibit editing published versions and validate settings keys, colors, image references, template names and sizes. Publishing requires an active shop and authorized owner; public reads must also check shop status. Absence of shop_publications means unpublished. Historical versions are retained. JSONB alone does not sanitize HTML or enforce a publication policy.

## Required follow-up before multiple shops can operate

Backfill existing operational data into a verified original shop, then add shop_id and same-shop foreign keys to inventory, batches, recipes, orders/payments/refunds, restocks, staff, requests, notifications and audit records. Change globally unique ingredient/drink names and order numbers to shop-scoped uniqueness where appropriate. Scope users through memberships, not users.role_id. Enforce membership/ownership on every private request, job, export and file operation. These seven new tables alone do not provide tenant isolation.

Do not run all migrations blindly against the 25-table database shown in the screenshot. First compare its schema with 001_initial.sql and establish a verified migration baseline if the tables were created manually; check whether 002_sessions.sql exists in that database. No baseline or database modifications were performed because connection authentication failed.

## Validation status

No SQL was applied or integration-tested. Verify on a disposable PostgreSQL database before deployment: shop/membership creation, cross-shop invitation/publication foreign-key rejection, invalid status rejection, owner retention, role checks and publication access. The latter policies require service code; SQL constraints do not implement them all.
