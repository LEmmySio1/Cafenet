# Browser services

api.ts is the shared client: relative /api paths, the in-memory bearer token, expiry handling and error mapping. auth.ts confirms account details with each attempt’s bearer before adopting it, revokes unused grants when possible, and clears local state before requesting server sign-out. Views call these services rather than duplicating fetch logic. See [web rules](../../AGENTS.md).
