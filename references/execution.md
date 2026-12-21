# Execution: ng update and nx migrate

How to run the update commands for a hop, the options that matter and the edge cases.

## Contents

- Running Angular CLI through the project
- ng update options
- The standard hop
- Optional migrations
- Re-running one migration
- Packages without schematics
- Nx workspaces
- Before ng update existed (v2 to v5)
- Peer dependency errors during update
- Sources

## Running Angular CLI through the project

Use the project's own CLI through its package manager so the version matches the lockfile:

| Package manager | Prefix |
|---|---|
| npm | `npx --no-install ng ...` |
| pnpm | `pnpm exec ng ...` |
| yarn | `yarn ng ...` |
| bun | `bunx ng ...` |

`ng update` installs the new versions itself with the detected package manager. Set `NG_CLI_ANALYTICS=false` in non-interactive runs (the scripts do).

## ng update options

From the official `ng update` reference:

| Option | Use |
|---|---|
| `--create-commits` / `-C` | One commit per migration. Always use it (v9+; earlier CLIs lack it). |
| `--allow-dirty` | Never. A dirty tree is a stop. |
| `--force` | Ignores peer dependency mismatches. Only with approval, logged as an exception. |
| `--next` | Prereleases. Never, unless the user targets a prerelease. |
| `--migrate-only` | Runs migrations without changing versions. |
| `--name <migration>` | With `--migrate-only`: runs one named migration. Works for one package only. |
| `--from` / `--to` | With `--migrate-only`: runs the migrations between two versions. One package only. |
| `--verbose` | More output when something fails. |

## The standard hop

```
<prefix> ng update @angular/core@<N> @angular/cli@<N> --create-commits
<prefix> ng update @angular/material@<N> --create-commits      # if Material/CDK are used
<prefix> ng update @ngrx/store@<N>                            # if NgRx, once that major exists
```

The exact commands for each hop are in the generated block of the hop file. After the commands:

1. Read every commit the update made (`git log --oneline <before>..HEAD`). Each migration commit is named after the migration.
2. Install with a frozen lockfile to prove the lockfile is consistent.
3. Do the manual items, then run the gate.

## Optional migrations

Some migrations are marked optional in `migrations.json` (shown as "optional: run only with approval" in the hop files). `ng update` asks about them in interactive mode and skips them otherwise. Run an approved one as its own step:

```
<prefix> ng update @angular/cli --name <migration-name> --migrate-only
```

Take the name from the hop file (it comes from the package's `migrations.json`). Never guess a name. To list what is installed: read `node_modules/@angular/core/schematics/migrations.json` or `node_modules/@schematics/angular/migrations/migration-collection.json`.

## Re-running one migration

If a migration commit was reverted or failed halfway:

```
<prefix> ng update @angular/core --migrate-only --name <migration-name>
<prefix> ng update @angular/core --migrate-only --from <old-version> --to <new-version>
```

Commit the result as its own step.

## Packages without schematics

Update them with the package manager, one or a few related packages per commit, to the version `deps-check.json` lists as `best` for the hop. Read their changelog for breaking changes. If none matches the new Angular major, stop and ask (golden rule 9). Do not use `overrides`/`resolutions` to force a peer range without approval.

## Nx workspaces

```
<prefix> nx migrate <nx-version>            # writes package.json changes and migrations.json
# review package.json and migrations.json, then install
<prefix> nx migrate --run-migrations --create-commits
```

Pick the Nx version from the Nx row of the hop file (from the official Nx/Angular version matrix). Notes:

- `nx migrate` updates Angular through `@nx/angular`. Do not run `ng update` for core in an Nx workspace.
- `--include=required|optional|all` decides which optional migrations land in `migrations.json`; default required. Optional ones need approval.
- `--run-migration=<id>` runs one migration from `migrations.json`.
- Delete `migrations.json` after running it, in its own commit.
- Do not use `--agentic` unless the user asks.

See `references/ecosystem/nx-monorepo.md`.

## Before ng update existed (v2 to v5)

Hops v2→v4 and v4→v5 have no `ng update`. Install the packages listed in the hop file with the package manager (`@angular/*@^4.0.0`, matching `typescript` and `rxjs`), then apply the guide items by hand. The v5→v6 hop starts with `ng update @angular/cli` (CLI 6) to migrate the workspace file.

## Peer dependency errors during update

`ng update` stops when a package's peer range does not allow the new version. Read the message: it names the package and its range.

1. Check `deps-check.json` for a version of that package that accepts the new major.
2. If one exists, include it in the same `ng update` command (`ng update @angular/core@N @angular/cli@N <pkg>@<version>`), or update it first if it also accepts the current major.
3. If none exists, stop and ask. `--force` is an exception that needs approval and a log entry.

## Sources

- https://angular.dev/cli/update
- https://angular.dev/update-guide
- https://nx.dev/docs/reference/nx-commands
- https://nx.dev/docs/technologies/angular/guides/angular-nx-version-matrix
