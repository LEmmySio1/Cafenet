# CafeNet release-readiness test plan

Owner: QA. Scope: GOAL workflows from TEAM-BRIEF.md. Integration tests run only against a disposable Docker PostgreSQL via `TEST_DATABASE_URL` (passed inline, never written to files). Each suite creates its own random database through `withIntegrationApp`.

Existing suites (baseline, to be re-run): pos, orders, expiry, reports, inventory, restock, movements, menu, staff, ownership, profile, plus `foundation.test.ts` (unit). Deferred-feature suites (finance, storefront, platform, workforce) are not extended.

Status key: EXISTS = covered by a current test (verified by reading, re-run later); NEW = QA will add; ON-FINDING = added when a teammate reports a FIXED finding.

## 1. POS checkout (`POST /shops/:shopId/orders`, `pos.use`)
| # | Case | Expected | Suite | Status |
|---|---|---|---|---|
| 1.1 | Happy path cash, server-side prices, discount | 201; totals = sum(items) - discount; change correct; stock deducted | pos | EXISTS |
| 1.2 | GCash happy path | 201; no change calc; payment row SUCCESS | pos | NEW |
| 1.3 | Client-supplied price/total ignored | server price used | pos | NEW |
| 1.4 | Tender below total | 400; no order, no stock change | pos | EXISTS |
| 1.5 | Discount > subtotal, negative, >2dp, non-numeric; quantity 0/negative/fractional/huge; empty lines; unknown/inactive variant; variant of another shop | 400/404; nothing written | pos | NEW |
| 1.6 | Duplicate checkout with same idempotency key (sequential) | same order returned, one order, one deduction | pos | EXISTS (partial) |
| 1.7 | Concurrent retry with same key | exactly one order and one deduction | pos | EXISTS (partial) |
| 1.8 | Same key, different payload | rejected (conflict) not silently replayed | pos | NEW |
| 1.9 | Different shop/user using same key | no cross-leak | pos | NEW |
| 1.10 | Allowed/denied by role | see section 9 | permissions | NEW |

## 2. Insufficient / expired stock
| 2.1 | Stock sufficient only in expired batch | 400/409; no order; no movement | pos | EXISTS (expired batch skipped) |
| 2.2 | Batch expiring "today" Manila (end-of-day inclusive) still usable; expired yesterday not | usable / not | expiry | NEW |
| 2.3 | Multi-ingredient recipe, 2nd ingredient short | full rollback, first ingredient untouched | pos | NEW |
| 2.4 | Allocation spans batches earliest-expiry first (FEFO), ties by batch_id | movements per batch, earliest first | pos | EXISTS |
| 2.5 | Ingredient with zero batches | 400 | pos | NEW |

## 3. Concurrent consumption
| 3.1 | N parallel checkouts (distinct keys) for last unit(s) | successes = floor(stock/need); no negative `quantity_remaining`; losers get 4xx not 500 | pos | EXISTS (last drink) / extend NEW |
| 3.2 | Parallel checkout vs waste on same batch | no negative balance, ledger consistent | movements | NEW |
| 3.3 | Parallel checkout vs cancel/refund of another order | no deadlock (all requests complete) | orders | NEW |

## 4. Partial-failure rollback
| 4.1 | Force failure mid-transaction (e.g. insufficient 2nd ingredient, constraint violation on payment) | no order, items, payments, movements, batch changes, idempotency row | pos | NEW |
| 4.2 | Cancellation failing midway leaves order status and stock unchanged | | orders | NEW |

## 5. Order service (prepare, serve, cancel) and receipts
| 5.1 | Status transitions PENDING -> PREPARING -> SERVED only forward; invalid/skip/backward rejected; repeat is idempotent or 4xx not 500 | orders | NEW |
| 5.2 | Cancelled/served order cannot be re-prepared | orders | NEW |
| 5.3 | Receipt: contains lines, discount, total, payment, change, shop name, Manila time; no password hashes/tokens/other-shop data; other-shop order id -> 404 | orders | NEW |
| 5.4 | Orders list: shop scoped, filters allowlisted, pagination bounded, BIGINT ids as strings | orders | NEW |
| 5.5 | Order totals equal sum of items minus discount (DB invariant query after every happy path) | pos | NEW |

## 6. Cancellation and stock return
| 6.1 | Cancel unserved order with reason restores deducted stock to the original batches; one refund, one disposition | orders | EXISTS |
| 6.2 | Reason required; empty/oversized rejected | orders | NEW |
| 6.3 | Double cancel (sequential and concurrent) | one restoration only | orders | NEW |
| 6.4 | Served order cancel: stock not restored (eligibility rule), refund recorded | orders | EXISTS |
| 6.5 | Restored stock into expired batch is not made sellable (expired stays expired) | orders | NEW (NEEDS-DECISION if policy unclear) |
| 6.6 | Ledger: sum(movements) == batch balance after cancel | movements | NEW |

## 7. Refunds (`refunds.approve`)
| 7.1 | Full refund of successful payment | 200; refund row; order status as designed | orders | NEW |
| 7.2 | Partial refunds summing to total | allowed | orders | NEW |
| 7.3 | Refund exceeding paid amount / cumulative over total | 400; DB constraint also holds | orders | NEW |
| 7.4 | Refund on unpaid/failed payment or other-shop order | rejected / 404 | orders | NEW |
| 7.5 | Concurrent refunds racing to exceed total | sum of refunds <= payment | orders | NEW |
| 7.6 | Amount formats: 0, negative, 3dp, exponent, huge | 400 | orders | NEW |

## 8. Inventory: batches, expiry, recipes, waste, receiving, alerts, reports
| 8.1 | Receive delivery (`inventory.receive`): creates batch with expiry date and ledger movement; batch.quantity_received == movement | inventory/restock | EXISTS (verify) |
| 8.2 | Receive: negative/zero/3dp+ quantity, past expiry, bad ids, other-shop supplier/ingredient | 400/404 | restock | NEW |
| 8.3 | Ledger invariant: for every batch, received - consumed - wasted +/- adjusted == quantity_remaining; checked after each workflow | movements | NEW (helper `assertLedgerMatchesBatches`) |
| 8.4 | Waste (`inventory.recordWaste`): earliest-expiry allocation, reason required, over-waste rejected, atomic | movements | EXISTS (partial) / extend NEW |
| 8.5 | Adjustments (`inventory.adjust`) cannot make batch negative; reason required | movements | NEW |
| 8.6 | Recipes: PUT replaces items atomically; quantity precision 3dp; duplicate ingredient rejected; other-shop ingredient rejected; inactive variant not sellable | menu | EXISTS (partial) / extend NEW |
| 8.7 | Expiry job: writes off each expired batch once (re-run is a no-op), Manila inclusive end-of-day, thresholds per shop | expiry | EXISTS |
| 8.8 | Low-stock alert at/below reorder level; no duplicate unread alerts on repeated check; scoped to shop; mark-read only own shop | expiry | EXISTS (partial) / extend NEW |
| 8.9 | Sales reporting: counts served+paid orders, subtracts refunds, excludes cancelled, Manila day boundaries, shop isolation, decimals exact, best sellers ordering | reports | EXISTS / extend NEW (boundary at 23:59:59 / 00:00 Manila) |
| 8.10 | BIGINT ids returned as strings everywhere in these payloads | all | NEW |

## 9. Role matrix (allowed and denied)
One parametrized suite `permissions.integration.test.ts`, driven from `shopPermissions.ts` so a new permission without a case fails. For each route below, call as OWNER, MANAGER, EMPLOYEE, non-member (expect 404), other-shop owner (404), no token (401), disabled membership (404), expired/revoked session (401).

| Permission | Routes | OWNER | MANAGER | EMPLOYEE |
|---|---|:-:|:-:|:-:|
| pos.use | POST orders | Y | Y | Y |
| orders.view | GET orders, GET receipt, GET cancellation | Y | Y | Y |
| orders.prepare | PATCH orders/:id/status | Y | Y | Y |
| orders.cancel | POST orders/:id/cancel | Y | Y | N (403) |
| refunds.approve | POST orders/:id/refund | Y | Y | N |
| inventory.view | GET ingredients, batches | Y | Y | Y |
| inventory.recordWaste | POST waste | Y | Y | Y |
| inventory.receive | POST restocks, GET restocks | Y | Y | N |
| inventory.adjust | POST adjustments | Y | Y | N |
| inventory.manage | POST/PATCH ingredients | Y | Y | N |
| restockRequests.create / review | POST / PATCH restock-requests | Y/Y | Y/Y | Y/N |
| menu.manage | drinks, variants, recipe writes | Y | Y | N |
| finance.view | GET reports/:kind | Y | Y | N |
| notifications.view | GET notifications, mark read, POST check | Y | Y | Y |
| shop.settings, staff.manageManagers, ownership.transfer | settings, manager invites, transfer | Y | N | N |

Additional security-adjacent cases (from `security`): manager cannot promote self or modify owner/manager; response bodies never contain `password_hash`, token or hash fields; session revoked after password change; login limiter locks after repeated failures; SHOP_SLUG isolation (a shop whose slug differs from configured returns 404); `shopPermissions.ts` vs `docs/roles-and-features.md` table parity (unit test). Deferred routes (finance records, purchase orders, storefront, platform, workforce kinds) must not bypass permission checks: expect 401/403/404 for under-privileged callers.

## 10. Unit tests (`foundation.test.ts`)
Decimal money/quantity parsing, Manila end-of-day expiry boundary, idempotency key validation, id validation, permission matrix vs docs, error responses are generic and carry a request id.

## 11. Static / build checks
`pnpm typecheck`, `pnpm lint` (web only), `pnpm build`, `pnpm test`, `pnpm --filter @coffee-inventory/api test:integration`.

## 12. Execution and reporting rules
- Until `TEST_DATABASE_URL` is provided, integration runs are NOT RUN; only typecheck/unit are run.
- Every FIXED finding gets a regression test named `<ID>: ...`, written to fail on the pre-fix behavior when feasible.
- Failures go to the file owner with test name and output; max 2 rounds per bug.
- Frontend flows have no automated UI suite (no test framework in apps/web, and no dependencies may be added); web is verified via typecheck/lint/build and the owner's flow list, marked as manual/unverified in the QA report.

## 13. Additions from teammates
- (backend) 1.9a: replay of a checkoutKey by a different user creates a new order (key is per-user); 1.8: same key with altered payload returns 409; 6.7: cancelling a PREPARING order whose stock return exceeds batch headroom returns 409 and changes nothing.
- (backend) NEEDS-DECISION, not tested until decided: BE-02 future `receivedAt` accepted; BE-04 100% discount yields a 0-amount payment.
- (QA) Unit-test env: `pnpm test` needs PORT, SHOP_SLUG and DATABASE_URL set (config/env.ts throws otherwise). QA runs it with PORT=3999, SHOP_SLUG=qa-unit and a dummy unreachable DATABASE_URL.
