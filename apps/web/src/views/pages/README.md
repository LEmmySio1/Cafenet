# Pages

Compose feature screens here; keep API communication in services and reusable controls in components. See [view ownership](../README.md).

## Role organization

| Folder | Role / purpose |
|---|---|
| public/ | Signed-out portal: home, about, contact, register, sign in, policies |
| super-admin/ | Platform administrator screens (platform console) |
| admin/ | Management screens for shop OWNER and MANAGER |
| employee/ | EMPLOYEE screens: own dashboard, restock requests, attendance and schedule |
| shared/ | Screens reused across authenticated roles, such as inventory, alerts and own profile |

Folder names organize code; they do not grant access. Menus come from the permissions in auth/shopPermissions.ts (via /me), and the backend must independently enforce them. Barista and cashier are both EMPLOYEE.

Keep shared screens in one place rather than copying them into role folders. Shared inventory can offer manager-only restocking controls while employees see only their allowed actions. Employee attendance/profile requests must be scoped to the authenticated user.

Add feature subfolders only when implementing their screens. Layout shells belong in ../layouts, reusable controls in ../components, API calls in ../../services, and navigation coordination in ../../controllers.

## Current scaffold

Role directories contain starter TSX pages listed in their local READMEs. All roles reuse shared POS, orders, inventory, notifications and account pages; each dashboard is role-specific; Sign out is an account-menu action. These files render headings and an unavailable message. They are now reachable through the workspace menus in controllers/workspaceNavigation.ts (owners and managers share management pages; employees get their own dashboard, restock requests, attendance and schedule; platform administrators get the Overview), but they are not completed features. UserRolesPage.tsx manages the legacy global roles and is intentionally not routed.

