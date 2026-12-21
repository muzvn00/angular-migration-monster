# Micro-frontends: Module Federation and Native Federation

## Contents

- Why federation changes the plan
- The fleet
- Packages
- Shared singletons
- Order inside each hop
- Moving from Module Federation to Native Federation
- Gate
- Sources

## Why federation changes the plan

The host and the remotes share Angular at runtime as singletons. Two different Angular majors on one page break: one copy wins, or the app fails to start. So the whole fleet must move hop by hop together, and no remote can be deployed on a new major before the host and the others are ready. Plan releases with the user: in most setups every repository of the fleet ships each hop in the same release window.

## The fleet

List every repository (host and remotes) in `.migration/gate.config.json`:

```json
{ "fleet": [ { "name": "orders", "path": "../orders" }, { "name": "billing", "path": "../billing" } ] }
```

`verify.mjs` reads `@angular/core` from each path and fails if a version differs from this repository. Each repository has its own `.migration/` folder, branch, baseline and gates; this skill runs in one repository at a time. Ask the user before touching another repository.

## Packages

| Setup | Package | Version rule |
|---|---|---|
| webpack Module Federation | `@angular-architects/module-federation` (+ `ngx-build-plus` in older setups) | Majors track Angular (latest 22.0.0). From 17 on it declares no Angular peer range, so npm will not warn about mismatches: keep its major equal to Angular's by hand. |
| esbuild Native Federation | `@angular-architects/native-federation` | 22.3.2 declares `@angular/build ~22.3.0`: keep host and remotes on the same Angular **minor**. |
| Nx | `@nx/angular` / `@nx/module-federation` | Follows the Nx version; see `nx-monorepo.md`. |

Update the federation package in each hop right after core and Material, using its `ng update` when it ships migrations.

## Shared singletons

In `webpack.config.js` / `federation.config.js`:

- `@angular/*`, `rxjs` and state libraries (`@ngrx/*`) must be shared as singletons.
- `strictVersion: true` makes a version mismatch fail loudly at runtime instead of loading two copies. Recommend it, ask before changing it.
- `shareAll(...)` shares every dependency; versions then come from each project's `package.json`, so the fleet's versions must match.

## Order inside each hop

1. Shared libraries used by several remotes (published packages or a shared repo).
2. Each remote: update, gate, tag. Do not deploy.
3. Host: update, gate with all remotes loaded locally, tag.
4. The user deploys the fleet together (not done by this skill).

## Moving from Module Federation to Native Federation

Moving from webpack to the esbuild `application` builder means Native Federation. This is a separate project with the user's approval, done after the target version is reached, across the whole fleet. Do not mix it with an Angular hop.

## Gate

Per repository: the standard gate plus the fleet version check. Across the fleet, a human must load the host with every remote in one environment and check the console for shared-module warnings. The report lists this.

## Sources

- https://github.com/angular-architects/module-federation-plugin
- https://www.npmjs.com/package/@angular-architects/module-federation
- https://www.npmjs.com/package/@angular-architects/native-federation
- https://webpack.js.org/plugins/module-federation-plugin/
