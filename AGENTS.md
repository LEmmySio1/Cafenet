# Contributor principles

## Scope and stack

Coffee Management (originally 12 Digos Coffee) is an inventory/POS workspace for one configured shop. Migration 004 scopes operational records and their relationships to shops (see apps/api/src/database/MULTI_MERCHANT.md). Use the installed stack: pnpm workspaces, React/Vite/TypeScript, Node HTTP, PostgreSQL and `pg`. Do not introduce Express, an ORM, JWTs, extra applications or generic CRUD frameworks without a demonstrated need. Current authentication uses revocable opaque bearer sessions. Workspace access is decided by active membership in the configured shop (OWNER, MANAGER, EMPLOYEE); `users.role_id` remains only for compatibility. Every shop-scoped endpoint must check the caller's permission for that shop on the server with `requireShopPermission` from `apps/api/src/auth/shopPermissions.ts`; [docs/roles-and-features.md](docs/roles-and-features.md) lists what each role may do.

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
## Backend review and repair

- Use docs/roles-and-features.md and docs/adr/0004-single-shop-scope.md as the current requirements baseline. Historical build prompts and earlier research are context, not authorization to restore deferred features or legacy roles. Verify implementation claims against code and tests; distinguish missing requirements, defects, and optional improvements.
- Trace affected workflows from route and server-side permission checks through controller validation, service transactions, model queries and database constraints. UI visibility is not authorization. Review active-shop isolation, current membership checks, manager/owner protections, explicit response fields, token handling and safe errors.
- For stock, recipes, orders, expiry, payments or refunds, follow the existing coffee-data-integrity skill. Check precision, retry/idempotency behavior, concurrent requests, rollback, batch allocation and compensating movements where relevant. Scheduled write-offs do not certify physical disposal.
- Simplify only demonstrated complexity: duplicated rules, unused code, unnecessary wrappers or layers, and confused responsibilities. Preserve intended behavior and API contracts. Do not replace the installed stack or introduce dependencies as a substitute for understanding the defect.
- Audit-only requests produce findings without implementation changes. Repair requests permit scoped fixes for confirmed defects and clearly required missing behavior. Record uncertain requirements rather than inventing product policy. Do not deploy, reset databases or alter retained business records as part of an audit.
- Report severity, affected file/line, reproducible scenario, impact and the smallest practical remedy. After fixes, report changed behavior, checks actually run, remaining findings and verification gaps. Never present an untested feature or a limited review as proof of complete security.
- Installed external skills are optional aids, not project dependencies. When available, relevant choices include ecc:production-audit, ecc:security-review, code-review-and-quality, code-refactoring-refactor-clean, ecc:backend-patterns and ecc:verification-loop. Apply only relevant guidance and preserve this repository's scope and stack.
