# Fixtures

## Static mini fixtures (in this folder)

Small, hand-written workspaces: `package.json`, a lockfile stub, `angular.json` or Nx `project.json` files, and a few source files. They have no `node_modules` and do not build. They exist to test the read-only phases: `detect.mjs`, `plan.mjs`, `deps-check.mjs` (which reads the public npm registry) and `coverage.mjs`.

| Fixture | Start | Tests |
|---|---|---|
| `v15-small-app` | Angular 15, one app | simple hop, dirty tree refusal |
| `v12-enterprise-app` | Angular 12, Material, NgRx, Universal, TSLint, Protractor, flex-layout, a publishable lib, yarn | long jump, cross-hop rules |
| `nx-v17-monorepo` | Nx 18 / Angular 17, pnpm, Jest | Nx flow |
| `v15-material-legacy` | Angular 15, Material `legacy-*` imports, NgRx | MDC migration, NgRx |
| `v16-universal-ssr` | Angular 16, `@nguniversal` | SSR move and host validation |
| `mfe-host-v16` | Angular 16, Module Federation host | fleet rules |
| `angularjs-hybrid` | AngularJS 1.8 + Angular 8 `UpgradeModule` | AngularJS strategy |
| `lib-author-v18` | Angular 18 library workspace | peer ranges, public API |
| `v10-agm-blocked` | Angular 10 with `@agm/core` (peers stop at Angular 10) | stop on incompatible dependency |
| `v22-modernize-only` | Angular 22 | modernization only, not-for-features |

Use one:

```
cp -r evals/fixtures/v15-small-app /tmp/amm-v15 && cd /tmp/amm-v15
git init -q && git add -A && git commit -qm init
node <skill>/scripts/detect.mjs
node <skill>/scripts/plan.mjs --to 22
```

`node scripts/selftest.mjs` copies every fixture to a temporary folder, runs `detect.mjs` and `plan.mjs` on it, and checks the suggested playbook.

## Real fixture projects (installs packages: ask first)

Phase 3 (running `ng update`, gates) needs real, installed projects. They are not stored here. Creating them downloads packages from npm and can take minutes and hundreds of MB each. **Ask the user before running any of these**, and prefer a container if they want nothing installed on their machine.

Use a Node version inside the range of the Angular version you create (see `references/hops/` requirements tables).

```
# Angular 15 app (Node 16 or 18)
npx @angular/cli@15 new amm-v15 --defaults --skip-git
# Angular 16 app with SSR (Universal)
npx @angular/cli@16 new amm-v16-ssr --defaults --skip-git && cd amm-v16-ssr && npx ng add @nguniversal/express-engine@16
# Angular 15 app with Material (then add legacy imports by hand to test the MDC path)
npx @angular/cli@15 new amm-v15-mat --defaults --skip-git && cd amm-v15-mat && npx ng add @angular/material@15
# Angular 18 library workspace
npx @angular/cli@18 new amm-lib --create-application=false --skip-git && cd amm-lib && npx ng generate library acme-components
# Nx workspace with Angular (pick the Nx version from the Nx/Angular matrix for the Angular major you want)
npx create-nx-workspace@<nx-version> amm-nx --preset=angular-monorepo
```

Then commit, and run the skill from Phase 0.

For Docker, one way that keeps the host clean (`node:<version>` must match the Angular range):

```
docker run --rm -it -v "$PWD:/work" -w /work node:18 bash
```
