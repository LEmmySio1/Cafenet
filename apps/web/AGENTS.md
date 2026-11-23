# Web rules

Inherit the root guide. Use React, Vite, TypeScript and existing CSS. Add routing/state/styling libraries only when a concrete feature requires them.

- Pages, layouts and reusable controls belong in src/views; API calls in src/services; transport contracts in src/models. src/controllers is for navigation coordination when needed, not database logic.
- Share an API client when connected features begin. Use relative /api paths and the proxy rather than duplicated server URLs.
- UI role checks only control presentation. Handle backend 401/403 and expiry. Never infer trusted privileges from editable browser state.
- Keep bearer tokens in memory; clear them on logout/expiry. VITE values are public, never secret storage.
- Prioritize readable, fast operations. Reuse controls; no artificial loading delays.
- Show units/currency and explicit loading/empty/error states. Provide labels, keyboard focus, readable contrast and touch-friendly controls; respect reduced motion and do not rely on color alone.
- Prevent repeated submissions and display only confirmed results as saved. Do not fabricate live inventory or sales data.
- Use bounded API pagination/search for growing history; small fixed menu lists do not need pagination by default.

Use the coffee-ui-review skill for UI work. Verification commands live in the root README.
