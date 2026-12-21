# Playbook: Nx monorepo

For Nx workspaces (`workspace.type: nx`). Read `references/ecosystem/nx-monorepo.md` first.

## Adjustments to the plan

- Every hop uses `nx migrate`, never `ng update` for Angular core.
- Pick the Nx version per hop from the hop file's Nx row so that only one Angular major moves at a time. Before installing, check `package.json`: if `@angular/core` moved more than one major, stop, revert and choose an older Nx.
- Review `migrations.json` with the user when it contains optional migrations or migrations that touch many projects.
- Run the migrations with `--create-commits`; delete `migrations.json` in its own commit.

## Gate

- `detect.mjs` lists projects from `project.json` files. The default gate runs each project's targets with `nx run`.
- Large workspaces: configure `commands` in `gate.config.json` to use `nx run-many -t <target>` (all projects) for the final gate of each hop. `nx affected` is fine while fixing, not for the final gate.
- Nx caching: the gate must not reuse results from before the update. Use `--skip-nx-cache` in the configured commands for the final gate.

## Libraries in the workspace

Buildable and publishable libraries (with `ng-package.json`) follow `playbooks/library-author.md` too: peer ranges, partial compilation, public API.

## Module Federation in Nx

Host and remotes inside one workspace move together in each hop (one `nx migrate`). Remotes in other repositories: follow `playbooks/micro-frontends.md`.
