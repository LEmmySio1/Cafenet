# Web ownership

See [root setup](../../README.md) and [web rules](AGENTS.md).

src/views/pages owns feature screens, views/layouts screen shells, and views/components reusable controls. src/services owns browser/API communication and src/models client contracts. Frontend models are not database query models. src/controllers coordinates navigation: PublicPortal.tsx (signed-out pages), Workspace.tsx (signed-in shell) and workspaceNavigation.ts (menus).

The public portal, sign-in and workspace shell work; workspace pages are placeholders until their features are built. Development uses the Vite /api proxy; production requires an equivalent reverse proxy. Keep authentication transport and API contracts aligned with the backend.

The [page directory guide](src/views/pages/README.md) defines public, platform administrator, manager, employee and shared screen ownership. Backend models/services remain organized by business feature, not duplicated by role.

The public home portal now provides working hash navigation to Home, About Us, Contact Us, Register and Sign In, with Privacy Policy and Terms of Use linked from the footer. Signing in swaps the public portal for the workspace (controllers/Workspace.tsx): one sidebar layout whose menu comes from the active shop membership role, a chooser for accounts with several shops or platform access, and a status screen for shops that are not active. Menus are defined in controllers/workspaceNavigation.ts and filtered by the permissions /me returns, so the browser keeps no copy of the role rules; they hide pages but the API must still authorize every request. See [public portal](src/views/pages/public/README.md) for its scope and account-service limitations.

