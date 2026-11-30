# Controllers

Validate feature input, call services/models, and translate results into HTTP responses. Follow [API rules](../../../AGENTS.md). Keep multi-query business transactions in services.

For authenticated routes such as `/shops/:shopId/ingredients`, the fourth handler argument contains path parameters. Call `await requireRouteShop(principal.userId, params, permission)` after checking the principal. Use the returned shop ID to filter every operational query.
