# 0001: Use pnpm workspaces

Status: Accepted, 2026-11-04.

The user requested pnpm support. The repository now uses pnpm workspaces and a pinned packageManager version, preserving the existing React/Vite/Node/PostgreSQL stack. Import the npm lock before removing it to preserve dependency resolution where supported. Root scripts delegate to workspace commands; no runtime framework change is needed.

pnpm-workspace.yaml defines members and pnpm-lock.yaml becomes the only lockfile. Setup and verification commands are maintained in the root README. Existing node_modules may need relinking during the package-manager transition.
