# Navigation controllers

Hash-based navigation: PublicPortal.tsx for signed-out pages, Workspace.tsx for the signed-in shell, and workspaceNavigation.ts for menus filtered by the permissions /me returns. React views own presentation; API calls belong in services. See [web ownership](../../README.md).
