# Browser services

api.ts is the shared client: relative /api paths, the in-memory bearer token, expiry handling and error mapping. auth.ts signs in and out. Views call these services rather than duplicating fetch logic. See [web rules](../../AGENTS.md).
