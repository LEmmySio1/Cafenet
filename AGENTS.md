# Contributor principles

## Scope and stack

Coffee Management (originally 12 Digos Coffee) is an inventory/POS workspace for independent coffee shops. The multi-shop foundation is staged: shops, memberships and sign-in exist, but operational tables stay single-shop until tenant scoping is added (see apps/api/src/database/MULTI_MERCHANT.md). Use the installed stack: pnpm workspaces, React/Vite/TypeScript, Node HTTP, PostgreSQL and `pg`. Do not introduce Express, an ORM, JWTs, extra applications or generic CRUD frameworks without a demonstrated need. Current authentication uses revocable opaque bearer sessions. Workspace access is decided by per-shop memberships (OWNER, MANAGER, EMPLOYEE) and separately provisioned platform administrators; `users.role_id` remains only for compatibility. Every shop-scoped endpoint must check the caller's permission for that shop on the server with `requireShopPermission` from `apps/api/src/auth/shopPermissions.ts`; [docs/roles-and-features.md](docs/roles-and-features.md) lists what each role may do.

Read the root README for setup; local AGENTS files add only area-specific instructions. Empty files add no requirements. Keep one authoritative home per rule; link instead of copying it. If instructions conflict, reconcile the decision rather than appending another exception.

## Change discipline

- Keep changes within the requested scope; preserve unrelated work and existing user decisions.
- Add abstractions, dependencies, folders and skills only when they solve a concrete problem. Do not scaffold empty feature implementations.
- Preserve strict TypeScript. Narrow untrusted input from `unknown`; avoid `any`. Match existing formatting.
- Do not edit generated `dist` output. Keep pnpm-lock.yaml synchronized with dependency changes; pnpm is the only package manager for this repository.
- Keep credentials, session tokens and real employee/payment records out of source, logs and fixtures. Frontend environment values are public.
- Do not claim a guard, migration or workflow is implemented merely because it is documented. Distinguish passed checks from checks not run.

## Verification and documentation

Use the commands in README. Run affected type/build/lint checks; test meaningful changes to authorization, calculations, transactions and failure handling. Database changes need a disposable database for integration verification; never point tests at live shop data. UI/API contract changes need both sides checked. Report unavailable checks.

Update the owning README when setup, behavior or workflows change. Update AGENTS only when contributor rules change. Write a brief decision note under docs/adr only for significant architectural, authorization or data-lifecycle choices; routine edits do not need one. Do not duplicate change logs across every folder.

## On-demand local skills

- For stock, recipe, order, expiry, payment or database integrity work, read [.agents/skills/coffee-data-integrity/SKILL.md](.agents/skills/coffee-data-integrity/SKILL.md).
- For POS/dashboard UI and interaction work, read [.agents/skills/coffee-ui-review/SKILL.md](.agents/skills/coffee-ui-review/SKILL.md).

These are repository workflows, not build dependencies or authority for unrelated actions. Load only the relevant skill. Do not import unrelated MedQueue healthcare rules, hosting preferences or entire skill bundles.

