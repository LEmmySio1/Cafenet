# CafeNet release-readiness team brief

Every teammate reads this whole file first. Part A is the user's brief, verbatim. Part B is the lead's addendum, with environment facts and coordination rules.

---

## Part A: User brief (verbatim)

Working directory: D:\Programming\demo2\Cafenet

=== FULL CONTEXT (every teammate reads this first) ===

Project: CafeNet (Coffee Management / 12 Digos Coffee). An inventory, POS and staff
workspace for ONE configured coffee shop per installation (docs/adr/0004-single-shop-scope.md).

Stack (do not change it): a pnpm workspace with Node 22.14+.
- apps/api: TypeScript, plain Node HTTP (NOT Express), PostgreSQL through `pg` with
  parameterized SQL, and no ORM.
- apps/web: React 19, Vite and TypeScript, with plain CSS.
Authentication uses revocable opaque bearer sessions (no JWTs).

Roles: OWNER, MANAGER and EMPLOYEE.
- apps/api/src/auth/shopPermissions.ts is the single source of truth for permissions.
- Every shop-scoped handler must call requireShopPermission on the server.
- What the UI shows or hides is presentation only, never security.

Read before starting:
- AGENTS.md
- README.md
- docs/roles-and-features.md
- docs/adr/0004-single-shop-scope.md
- the AGENTS.md inside your own area
For stock, order, payment or DB work, read .agents/skills/coffee-data-integrity/SKILL.md.
For UI work, read .agents/skills/coffee-ui-review/SKILL.md.

GOAL: Release-readiness audit and repair of these priority workflows: POS checkout,
order service (prepare, serve, cancel), receipts, refunds, batch inventory with expiry,
recipes, waste recording, receiving deliveries, low-stock/expiry alerts, and sales
reporting. Find confirmed defects, fix them within scope, and prove the fixes with
tests.

Hard rules:
- Do NOT restore deferred features: storefront, platform admin, purchase orders,
  finance records, leave, multi-shop switching.
- Do NOT add dependencies, frameworks, an ORM or Express. pnpm is the only package
  manager. If you think a dependency is needed, message the team lead and wait.
- Never edit an applied migration. Schema changes go in a NEW numbered SQL file.
- Never run tests against real shop data, the local coffee_inventory_qa database or
  tmp/qa/. Use a disposable PostgreSQL database as described in
  apps/api/src/database/README.md. If none is available, say so and do not claim the
  check passed.
- Do not deploy, reset databases, commit, or push.
- No secrets, tokens or real staff/payment data in code, logs, fixtures or reports.
- Documented behavior is a claim to verify against the code, not proof.

Checks: pnpm typecheck, pnpm lint (web only), pnpm build, pnpm test (API foundation
suite), and pnpm --filter @coffee-inventory/api test:integration (needs a disposable
database).

=== SHARED RULES ===

OWN SPECIFIC FILES: Edit only the files listed under your role. If you need a change in
someone else's file, message its owner with the exact change and the reason. Never
edit another teammate's file.

DEFINE OUTPUT: Every teammate writes a report at docs/reviews/<role>.md. Each finding
in the report has:
- ID, for example DB-01
- Severity: CRITICAL, HIGH, MEDIUM or LOW
- file:line
- a reproducible failure scenario
- impact
- the fix, or "proposed" if the file belongs to someone else
- Status: FIXED, OPEN or NEEDS-DECISION
The report ends with the checks you ran, their results, and the checks you could not
run.

NAME RECIPIENTS: Send messages to a named teammate, never "the team". Reply to every
message you receive. If a decision is unclear, ask the owner rather than guessing.

=== TEAMMATES ===

1. Database Manager
Owns:
- apps/api/src/database/** (new migrations only; never edit existing ones)
- apps/api/src/app/models/**
- docs/reviews/database.md
Task: Audit the schema and the queries behind the GOAL workflows. Check:
- batch totals match received quantities
- the movement ledger matches batch balances
- earliest-expiry allocation
- inclusive Manila end-of-day expiry
- order totals match their items
- refunds never exceed successful payments
- shop-scoped constraints
- BIGINT IDs are handled as strings
- exact decimal precision
- every query is parameterized
Fix the confirmed defects in your files.
Output: docs/reviews/database.md, plus any new migration files.
Send to:
- Backend Dev: any change to a model function's signature or behavior, as soon as you
  make it.
- QA Engineer: "database complete", with your file list and the invariants to test.

2. Backend Dev
Owns:
- apps/api/src/app/controllers/**
- apps/api/src/app/services/**
- apps/api/src/routes.ts
- apps/api/src/app.ts
- apps/api/src/http/**
- apps/api/src/config/**
- README.md and apps/api/README.md
- docs/reviews/backend.md
Task: Trace each GOAL workflow from route to permission check to controller validation
to service transaction to model. Check:
- one checked-out client per transaction, with correct lock order
- idempotency and retry for checkout (migration 022)
- rollback on partial failure
- stock returned correctly on cancellation
- field allowlists on input
- explicit response fields
- generic errors that carry request IDs
Fix the confirmed defects in your files. Update the READMEs if behavior changes.
Output: docs/reviews/backend.md
Send to:
- Database Manager: any query or model change you need.
- Security Engineer: every route you add or change, with the permission it should
  require.
- Frontend Dev: any change to an API request or response shape, before you make it.
- QA Engineer: "backend complete", with your file list and changed endpoints.

3. Security Engineer
Owns:
- apps/api/src/auth/**
- apps/api/src/app/middleware/**
- docs/roles-and-features.md
- docs/reviews/security.md
Task: Audit:
- authentication, session expiry and revocation (including on password change)
- the login limiter
- requireShopPermission on EVERY shop-scoped route in routes.ts and its handlers
- configured-shop isolation (SHOP_SLUG)
- owner and manager protections (managers cannot promote themselves or touch owners
  or managers)
- invitation token handling
- tokens kept out of URLs, logs and browser storage
- input allowlists
- injection
- response fields leaking hashes
- in the web app: tokens stored in memory only, and no innerHTML with server data
Fix the confirmed defects in your own files. Send proposed fixes for other files to
their owners. Keep docs/roles-and-features.md in sync with shopPermissions.ts.
Output: docs/reviews/security.md
Send to:
- Backend Dev, Database Manager or Frontend Dev: each CRITICAL or HIGH finding in their
  files, immediately.
- QA Engineer: "security complete", with the permission cases to test (allowed and
  denied, per role).

4. Frontend Dev
Owns:
- apps/web/** (src/views, src/services, src/models, src/controllers, CSS,
  apps/web/README.md)
- docs/reviews/frontend.md
Task: Audit these screens:
- POSPage
- OrdersPage
- OrderReceipt
- CancelOrderDialog
- InventoryPage
- IngredientBatches
- AdjustmentsWastePage
- RestockRequestsPage and RestockHistoryPage
- NotificationsPage
- SalesOverviewPage and BestSellersPage
- DrinksRecipesPage
For each screen, check:
- request and response shapes match the API exactly
- double submits are prevented, and only confirmed results are shown as saved
- 401, 403 and session expiry are handled
- loading, empty and error states exist
- units and currency are shown
- no fabricated live data
- labels, keyboard focus and contrast
- status is not shown by color alone
- touch-friendly controls, and the layout works on a narrow screen
Fix the confirmed defects in your files.
Output: docs/reviews/frontend.md
Send to:
- Backend Dev: any mismatch between the API contract and the UI, with the endpoint
  and the field.
- Security Engineer: anything involving token handling or rendering server data.
- QA Engineer: "frontend complete", with your file list and the UI flows to check.

5. QA Engineer
Owns:
- apps/api/src/*.test.ts and apps/api/src/*.integration.test.ts
- apps/api/src/integrationTestApp.ts
- docs/reviews/test-plan.md and docs/reviews/qa-report.md
Task:
a) Right away, write docs/reviews/test-plan.md covering every GOAL workflow:
   - happy paths
   - duplicate or retried checkout
   - insufficient or expired stock
   - concurrent consumption of the same batch
   - partial-failure rollback
   - refund limits
   - cancellation stock returns
   - per-role allowed and denied access for each permission
   Send the plan to each teammate and ask "anything missing for your area?"
b) Write or extend tests for each FIXED finding as the teammates report them.
c) Once you have "complete" from all 4 teammates, run: pnpm typecheck, pnpm lint,
   pnpm build, pnpm test, and test:integration on a disposable database. Re-verify
   every FIXED finding.
d) Send each failure to the owner of the file, with the test name and output. The
   owner replies "fixed: <change>". Re-test, then reply "verified" or
   "still failing". Allow at most 2 rounds per bug.
Output:
- docs/reviews/qa-report.md: PASS/FAIL per check and per finding, with the command
  output
- the open bugs and their owners
- the checks that could not run, and why
Send to:
- the file owners: bugs.
- Team lead: the final summary: pass/fail counts, open CRITICAL/HIGH findings,
  NEEDS-DECISION items, unverified checks, and a ready / not ready verdict.

=== HANDOFF ORDER ===
1. QA shares the test plan with all 4 teammates. Everyone starts auditing in parallel.
2. Database Manager tells Backend Dev about model changes, then Backend Dev wires them
   in.
3. Backend Dev tells Security Engineer about route changes, and Security Engineer
   reviews them.
4. Backend Dev tells Frontend Dev about contract changes, and Frontend Dev updates the
   UI.
5. Each of the 4 sends "<role> complete" to QA. QA verifies and loops fixes back to
   the owners.
6. QA sends the final summary to the team lead.

---

## Part B: Lead addendum (environment and coordination)

**Teammate names (use these exactly for SendMessage):**

| Role | Name | Report file |
|---|---|---|
| Database Manager | `database` | docs/reviews/database.md |
| Backend Dev | `backend` | docs/reviews/backend.md |
| Security Engineer | `security` | docs/reviews/security.md |
| Frontend Dev | `frontend` | docs/reviews/frontend.md |
| QA Engineer | `qa` | docs/reviews/test-plan.md, docs/reviews/qa-report.md |
| Team lead | the main session | escalations, dependency questions, unowned files |

**Environment**

- **Shell paths.** Your shell starts outside the project. Prefix every command with `cd "D:/Programming/demo2/Cafenet" &&`, and use absolute paths for file tools (for example `D:\Programming\demo2\Cafenet\apps\api\...`).
- **Dependencies.** The lead has already installed them with `pnpm install --frozen-lockfile`. Do not run `pnpm install` or `pnpm add`.
- **Platform.** Windows. The Bash tool is Git Bash.
- **Git.** The project is a git repository. Use `git diff` / `git status` to see changes, but never commit, stash, reset or checkout.
- **Test database.**
  - `TEST_DATABASE_URL` is NOT available yet. The lead is starting a throwaway Docker PostgreSQL container and will message every teammate the URL when it is ready.
  - Until then, integration tests are "NOT RUN (no disposable DB yet)". Never point anything at the local postgresql-x64-18 service or any `DATABASE_URL` from `apps/api/.env`.
  - When you get the URL, pass it inline per command, for example `TEST_DATABASE_URL='<url>' pnpm --filter @coffee-inventory/api test:integration`. Never write it into a file, report or log.
  - Each integration suite creates and drops its own randomly named database, so running suites concurrently is safe.
  - To save time, run single suites while iterating (`npx tsx --test src/pos.integration.test.ts` from `apps/api`). QA runs the full suite.

**Coordination**

- **Migrations.** The highest applied migration is `024_drink_images.sql`, so the next is `025_...`. Only `database` creates migrations. Number them sequentially, and tell `backend` and `qa` about each one.
- **Tests belong to `qa`.** Other teammates may propose test cases to `qa`, but must not edit test files.
- **Files nobody owns.** Ask the team lead before changing `apps/api/src/index.ts`, `apps/api/src/routes/AGENTS.md`, any `package.json`, `pnpm-lock.yaml`, `docs/adr/**`, root `AGENTS.md`, or any other file not listed above.
- **Deferred-feature code.** For example: controllers/financeRecords.ts, purchaseOrders.ts, storefront.ts, and the platform/workforce paths. This is out of scope: do not fix, extend or restore it. Report it only if it is reachable from a GOAL workflow or breaks the build or tests. If it exposes a live route that bypasses permissions, that IS a security finding.
- **Scope of fixes.** Fix only confirmed defects, with the smallest change. Don't refactor for style, and don't invent product policy. Record unclear product rules as NEEDS-DECISION.
- **Before you report "<role> complete".**
  - Run `pnpm typecheck` (and `pnpm lint` if you touched apps/web).
  - Make sure your report has the required per-finding fields and a "checks run / not run" section.
- **When you're done.** After sending "<role> complete" and answering QA's follow-ups, stay available. Don't shut down until the lead asks.
