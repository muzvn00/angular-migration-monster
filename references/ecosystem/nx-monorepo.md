# Nx workspaces

## Use nx migrate, not ng update

In an Nx workspace, Angular is updated through Nx plugins (`@nx/angular`, formerly `@nrwl/angular`). Running `ng update @angular/core` directly fights the Nx migrations.

```
<prefix> nx migrate <nx-version>
# review package.json and migrations.json
<pm> install
<prefix> nx migrate --run-migrations --create-commits
```

## Choosing the Nx version per hop

Nx supports a range of Angular versions per Nx major. The hop file shows the Nx versions that support the hop's Angular major (from the official Nx/Angular version matrix). Pick the **lowest Nx version that supports the target Angular major** when the user wants one Angular major per hop; a recent Nx can jump several Angular majors at once, which breaks golden rule 2.

When the matrix allows it, pass the Angular version explicitly so Nx does not pick the newest:

```
<prefix> nx migrate <nx-version> --to="@angular/core@<N>.x"
```

UNVERIFIED: the `--to` package override behaves the same in every Nx major; check `nx migrate --help` of the installed Nx before using it, and confirm in `package.json` before installing that only one Angular major moved.

## Reviewing migrations.json

- Lists Nx and Angular migrations to run. Optional ones appear only with `--include=optional` or `all`; they need approval.
- To run one: `nx migrate --run-migrations --run-migration=<id>` (UNVERIFIED in old Nx majors; check `--help`).
- Commit `migrations.json` deletion after the run.

## Gates in Nx

`detect.mjs` reads `project.json` files. The gate runs `nx run <project>:<target>` per project. For large workspaces the user may prefer `nx affected` while fixing; the final gate of a hop runs every project (`nx run-many -t build test lint` can be set in `gate.config.json` `commands`).

## Nx-specific risks

- `@nrwl/*` → `@nx/*` package rename happened through Nx migrations; do not rename by hand.
- Jest presets and ESLint configs are managed by Nx; take their changes from migrations.
- Module Federation in Nx uses `@nx/angular/module-federation` (or `@nx/module-federation`): see `micro-frontends.md`.
- Nx Cloud: no change needed for the migration; do not change its configuration.

## Sources

- https://nx.dev/docs/features/automate-updating-dependencies
- https://nx.dev/docs/reference/nx-commands
- https://nx.dev/docs/technologies/angular/guides/angular-nx-version-matrix
