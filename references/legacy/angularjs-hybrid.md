# AngularJS (1.x) to Angular

AngularJS support officially ended in January 2022. Moving off it is a rewrite of every AngularJS piece, done in steps. This file covers how to choose a strategy, how to run a hybrid app with `@angular/upgrade/static`, and how this fits the hop-by-hop Angular upgrade.

## Contents

- Choosing a strategy
- What the skill does and does not do
- Hybrid setup
- Migrating pieces
- Sequencing with Angular hops
- Hybrid-specific hop items
- Cut-over
- Gates in a hybrid app
- Sources

## Choosing a strategy

Present the three options with the facts from `profile.json` (AngularJS module count, Angular version present, size, test coverage) and let the user decide:

| Strategy | Fits when | Cost |
|---|---|---|
| **Hybrid, incremental** (`UpgradeModule`) | Large app, must keep shipping, good e2e tests | Two frameworks at runtime for a long time; bigger bundle; change detection across both |
| **Vertical slices** (route by route, `downgradeModule` or separate apps behind one shell) | Features are separable by route | Duplicate shell work; shared services need a bridge |
| **Rewrite** | Small app, poor code quality, or the business wants a redesign | No intermediate releases unless the old app keeps running in parallel |

Record the choice and its reasons in the log. The rest of this file covers the hybrid route, which is the one with official tooling.

## What the skill does and does not do

- It upgrades the **Angular** side of a hybrid app hop by hop, like any other project, with the hybrid items below.
- It can set up the hybrid bootstrap and convert pieces one at a time **when the user asks**, each piece in its own commit with a gate.
- It does not rewrite AngularJS code in bulk or invent equivalents for AngularJS libraries.

## Hybrid setup

With `@angular/upgrade/static` (the dynamic `UpgradeAdapter` was removed in v21):

1. AngularJS code must be loadable by the Angular build (ES modules or a bundled script in `angular.json` `scripts`). Bower-installed AngularJS: move it to npm first (own step).
2. Angular root module imports `UpgradeModule` and bootstraps AngularJS in `ngDoBootstrap()` with `this.upgrade.bootstrap(document.body, ['appModuleName'])`. Remove `ng-app` from `index.html`.
3. For better performance when most code is still AngularJS, `downgradeModule` bootstraps Angular lazily; it changes how change detection is triggered (read the API docs before choosing it).
4. Gate: app starts, AngularJS routes work, e2e passes.

## Migrating pieces

Bottom-up, leaf first:

| Piece | Tool |
|---|---|
| Service (AngularJS → Angular) | Rewrite as `@Injectable`; expose to AngularJS with `downgradeInjectable` |
| Service (Angular needs an AngularJS service) | Provider with a factory reading `$injector` (`upgrade` docs pattern) |
| Component/directive (AngularJS → Angular) | Rewrite as an Angular component; use it in AngularJS templates with `downgradeComponent` |
| Angular template needs an AngularJS component | Wrap it with `UpgradeComponent` (only for component-style directives) |
| Filters | Rewrite as pipes |
| Routing | Keep one router in charge; move routes to the Angular router last, when most screens are Angular |

One piece per commit; unit tests for the new Angular piece; e2e for the screen.

## Sequencing with Angular hops

- If the Angular side is old, upgrade Angular first to a recent major **with the hybrid running**, then convert pieces. New conversions on an old Angular version would be converted twice.
- Pause conversions during a hop; resume after the hop is green.
- `@angular/upgrade` is part of the Angular framework packages and moves with `ng update` (latest 22.3.4).

## Hybrid-specific hop items

Items flagged `[ngUpgrade]` in the hop checklists apply. Notable ones:

- v2→v4 / v4→v5: `downgradeInjectable` return value changed; imports move to `@angular/upgrade/static`.
- v12→v13: the router no longer replaces the browser URL when a new navigation cancels an ongoing one. Hybrid apps that rely on `navigationId` being present on initial navigations handled by the Angular router must follow the guide item `v13 router URL replacement`.
- v20→v21: `UpgradeAdapter` removed.
- v21→v22: `getAngularLib()`/`setAngularLib()` → `getAngularJSGlobal()`/`setAngularJSGlobal()` (guide item `22.0.0-upgrade-angular-js-global-migration`).

## Cut-over

When no AngularJS module remains (`detect.mjs` reports 0 `angular.module(` calls and the `angular` package is unused):

1. Remove the AngularJS bootstrap and `UpgradeModule`.
2. Remove `angular`, AngularJS plugins and `@angular/upgrade` from `package.json`.
3. Remove AngularJS scripts from `angular.json` and global typings (`@types/angular`).
4. Gate, then tag `migration/angularjs-removed`.

## Gates in a hybrid app

- Unit tests of both frameworks run (AngularJS tests often use Karma with a separate config: add it to `gate.config.json` `commands`).
- E2E is the main safety net: the gate needs it. If there is none, ask the user before starting and record the risk.
- Bundle size grows during the hybrid period; set `bundleGrowthFailPercent` with the user and log it.

## Sources

- https://v17.angular.io/guide/upgrade
- https://v17.angular.io/guide/upgrade-setup
- https://v17.angular.io/guide/upgrade-performance
- https://angular.dev/api/upgrade/static/UpgradeModule
- https://angular.dev/api/upgrade/static/downgradeModule
- https://docs.angularjs.org/misc/version-support-status
- https://angular.dev/update-guide
