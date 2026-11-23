---
name: coffee-ui-review
description: Build or review React POS and inventory screens for staff, focusing on accessible interactions and accurate API state. Skip backend-only work.
---

# Coffee UI workflow

Read apps/web/AGENTS.md and preserve the existing React/Vite conventions.

1. Identify the staff task and permitted actions. Prioritize checkout speed and clear units/status over decoration.
2. Reuse components. Keep API logic in services and client contracts in models. Do not invent sales metrics or label cached values as live.
3. Check relevant loading, empty, validation, unauthorized, expired-session and failure states. Prevent duplicate submissions; display real progress without artificial delays.
4. Verify labels, keyboard access, visible focus, readable contrast, touch-friendly controls and reduced motion. Do not communicate status through color alone.
5. Review rendered behavior on expected checkout hardware and narrow screens. Run the root README's web checks. Verify both API contracts and resulting UI for connected features; report unavailable checks.

A new design library, animations, external fonts and visual novelty are optional, not prerequisites.
