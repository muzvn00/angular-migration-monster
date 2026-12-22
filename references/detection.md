# Detection: reading profile.json

`scripts/detect.mjs` only reads files. It writes `.migration/profile.json`, adds a line to the log and prints a summary. This file explains each field and what to do with it.

## Contents

- Running it
- Versions and AngularJS
- Workspace and builders
- Ecosystem
- Code metrics and findings
- Repository facts
- Risk score
- Suggested playbook
- When detection is wrong
- Sources

## Running it

```
node <skill>/scripts/detect.mjs [--root <dir>] [--quiet]
```

Run it from the project root, or pass `--root`. It works without `node_modules`; installed versions are reported when they exist, declared ranges otherwise. Run it again after every hop when you need fresh numbers: it overwrites `profile.json` and keeps `state.json`.

## Versions and AngularJS

| Field | Meaning | Action |
|---|---|---|
| `angular.core/cli/compilerCli/buildAngular/build` | `{ declared, installed, major }` per package | `start.angularMajor` is the major of `@angular/core`, null for AngularJS only |
| `angularVersionsMismatch` | `@angular/*` packages on different majors | Align them on the current major **before** hop 1 (the plan adds this rule) |
| `angularjs` | `angular` package, `@angular/upgrade`, `bower.json`, number of `angular.module(` calls | Any hit → AngularJS playbook and `references/legacy/angularjs-hybrid.md` |
| `tooling.typescript/rxjs/zonejs/tslib` | Declared and installed versions | Compared with each hop's ranges in the plan |
| `node` | Running Node version and the range the current Angular needs | Outside the range → switch Node before the baseline (ask first) |

## Workspace and builders

- `workspace.type`: `angular-cli`, `angular-cli-multi-project`, `angular-cli-1` (`.angular-cli.json`), `nx`, or `none`.
- `workspace.projects`: name, type, root and the builder of each target.
- `builderFlags`: booleans used by the plan and the gates (`browserWebpack`, `application`, `customWebpack`, `karma`, `jest`, `vitest`, `protractor`, `cypress`, `playwright`, `ngPackagr`, `tslintBuilder`, `eslintBuilder`, `serverWebpack`, `ssrDevServer`, `prerender`).
- `workspace.publishableLibs`: libraries with an `ng-package.json`. Their peer ranges and public API are protected (golden rule 9).

## Ecosystem

`ecosystem` lists Material/CDK (with major), flex-layout, NgRx packages, SSR (`universal` packages, `angularSsr`, `platformServer`), federation (`moduleFederation`, `nativeFederation`, config files), i18n, lint (TSLint, ESLint), testing tools, Nx packages, and `others`: every other dependency whose name suggests Angular (`ng*`, `@ng-*`, `angular*`). `deps-check.mjs` looks up `others` in the npm registry.

## Code metrics and findings

Regex counts over `.ts` and `.html` files, skipping `node_modules`, `dist`, `.angular`, `.nx` and `.migration`. They are estimates for planning, not proof.

- `ratios.standalone`, `ratios.controlFlow`: share of standalone declarations and of `@if/@for/@switch` blocks vs structural directives. They tell how much Phase 4 work there is.
- `zoneDependent`, `onPush`: matter for v22 defaults and for zoneless.
- `testSkips`, `tsIgnore`, `explicitAny`: baseline counts. The gate's diff scan blocks new ones.
- `findings`: Material `legacy-*` imports (blocker before v17), `entryComponents`, `RouterTestingModule`, `@angular/http`, `ComponentFactoryResolver` (removed in v22), Hammer.js (removed in v22), Universal imports, `renderModule`, `CommonEngine`, AngularJS module files, federation configs.

## Repository facts

`repo`: git state (clean, branch, is a repo), CI files, registries from `.npmrc`/`.yarnrc`, `patch-package` patches, `overrides`/`resolutions`, `postinstall` and the `scripts` of `package.json`. A private registry means `deps-check.mjs` may need the user's npm auth: it uses the project's `.npmrc` through `npm view` and never reads tokens.

## Risk score

Points are added for each reason (listed in `risk.reasons`):

| Reason | Points |
|---|---|
| AngularJS present | 30 |
| AngularJS only, no Angular side yet | 60 more |
| Each major hop to latest | 3 (max 45) |
| Start at v8 or older (View Engine) | 15 |
| Not a git repository | 20 |
| Federation | 20 |
| More than 5 projects | 1 per project (max 20) |
| `@nguniversal` packages | 12 (other SSR: 8) |
| Custom webpack builder | 10 |
| Material `legacy-*` imports or Material < 15 | 10 |
| More than 15 Angular third-party packages | 10 |
| More than 200 000 lines | 10 |
| Publishable libraries | 8 |
| Mixed `@angular/*` majors | 8 |
| TSLint, Protractor, flex-layout, patches, several lockfiles | 5 each |
| Many zone-dependent APIs | 3 |

Level: **high** at 70 or more, **medium** at 35 or more, otherwise **low**. Use it to choose how often to stop for the user (see `planning.md`), not as a go/no-go answer.

## Suggested playbook

In this order: AngularJS → `angularjs-to-angular`; federation → `micro-frontends`; Nx → `nx-monorepo`; publishable libraries and no app → `library-author`; more than 3 projects, SSR, NgRx, publishable libraries, many third-party packages, more than 50 000 lines, or CI with several projects → `enterprise-app`; otherwise `small-app`. The playbook only adds steps; the golden rules stay the same.

## When detection is wrong

Correct `profile.json` by hand only for facts the script cannot see (for example a server bundle started by a custom script). Write the change and the reason in `MIGRATION_LOG.md`. For check commands, prefer `.migration/gate.config.json` (see `verification-gates.md`).

## Sources

- https://angular.dev/reference/configs/workspace-config
- https://angular.dev/reference/versions
- https://nx.dev/reference/project-configuration
