# Angular v2 to v4

Every hop file has the same sections. The generated block (requirements, commands, automatic migrations and the full update guide checklist) is rebuilt by `scripts/refresh-data.mjs`; everything outside it is written by hand and kept on refresh. Facts outside the block come from the sources listed at the end; anything not confirmed by an official source is marked `UNVERIFIED:` and is never applied automatically.

## Contents

- What this hop is about
- Requirements, commands, automatic migrations, update guide checklist (generated)
- Manual steps the schematics do not cover
- Deprecations to clear before the next hop
- Ecosystem notes
- Common failures and fixes
- Extra verification for this hop
- Sources

## What this hop is about

Angular 3 never shipped: the router package was already at 3.x, so the framework jumped from 2 to 4 to put every package on one version. There is no `ng update` for this hop. Update the packages with the package manager, following the generated commands. Main themes: animations move to `@angular/animations` and `<template>` becomes `<ng-template>`. **Risk: medium.** The code changes are mechanical, but tooling of this age (CLI 1.x, old Node) is often hard to run again.

## Generated data

<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->

### Requirements

| | Range | Source |
|---|---|---|
| Node.js | ^6.9.0 \|\| ^8.9.0 | angular.dev/reference/versions (npm engines: n/a) |
| TypeScript | >=2.1.6 <2.5.0 | angular.dev/reference/versions (compiler-cli peer: ^2.0.2) |
| RxJS | ^5.0.1 | angular.dev/reference/versions |
| zone.js | ^0.8.4 | @angular/core peerDependencies |
| Angular CLI | 1.4.x | npm / versions table |

Latest patches: core 4.4.7, cli n/a, material n/a, @ngrx/store 4.1.1.

### Commands

- `<pm add> @angular/{animations,common,compiler,compiler-cli,core,forms,http,platform-browser,platform-browser-dynamic,platform-server,router}@^4.0.0 typescript@'>=2.1.0 <2.4.0'` — Before Angular CLI 6 there is no ng update. Install the Angular packages your project already uses at the new version, as the update guide shows.

### Automatic migrations shipped with the update

None published in migrations.json for this hop (before v8 the packages shipped no core migrations).

### Update guide checklist

From angular.dev/update-guide data (401 steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].

#### Before the update (4)

- **Extends OnInit** (basic)  Ensure you don't use `extends OnInit`, or use `extends` with any lifecycle event. Instead use `implements <lifecycle event>.` _Search:_ `extends OnInit`, `extends`, `implements <lifecycle event>.`
- **Deep Imports** (advanced)  Stop using deep imports, these symbols are now marked with ɵ and are not part of our public API.
- **invokeElementMethod** (advanced)  Stop using `Renderer.invokeElementMethod` as this method has been removed. There is not currently a replacement. _Search:_ `Renderer.invokeElementMethod`
- **DefaultIterableDiffer** (advanced)  Stop using `DefaultIterableDiffer`, `KeyValueDiffers#factories`, or `IterableDiffers#factories` _Search:_ `DefaultIterableDiffer`

#### During the update (5)

- **Non Animations Module** (basic)  If you use animations in your application, you should import `BrowserAnimationsModule` from `@angular/platform-browser/animations` in your App `NgModule`. _Search:_ `BrowserAnimationsModule`, `@angular/platform-browser/animations`, `NgModule`
- **Native Form Validation** (medium)  Angular began adding a `novalidate` attribute to form elements when you include `FormsModule`. To re-enable native forms behaviors, use `ngNoForm` or add `ngNativeValidate`. _Search:_ `novalidate`, `FormsModule`, `ngNoForm`, `ngNativeValidate`
- **RootRenderer** (advanced)  Replace `RootRenderer` with `RendererFactoryV2` instead. _Search:_ `RootRenderer`, `RendererFactoryV2`
- **downgradeInjectable** (advanced) [ngUpgrade] The return value of `upgrade/static/downgradeInjectable` has changed. _Search:_ `upgrade/static/downgradeInjectable`
- **Animations Tests** (advanced)  If you use Animations and tests, add `mods[1].NoopAnimationsModule` to your `TestBed.initTestEnvironment` call. _Search:_ `mods[1].NoopAnimationsModule`, `TestBed.initTestEnvironment`

#### After the update (12)

- **Template Tag** (basic)  Rename your `template` tags to `ng-template` _Search:_ `template`, `ng-template`
- **OpaqueToken** (medium)  Replace any `OpaqueToken` with `InjectionToken`. _Search:_ `OpaqueToken`, `InjectionToken`
- **DifferFactory** (advanced)  If you call `DifferFactory.create(...)` remove the `ChangeDetectorRef` argument. _Search:_ `DifferFactory.create(...)`, `ChangeDetectorRef`
- **ErrorHandler Parameter** (advanced)  Stop passing any arguments to the constructor for ErrorHandler
- **ngProbeToken** (advanced)  If you use ngProbeToken, make sure you import it from @angular/core instead of @angular/platform-browser
- **TrackByFn** (advanced)  If you use TrackByFn, instead use TrackByFunction
- **Dynamic ngUpgrade** (basic) [ngUpgrade] Replace `downgradeComponent`, `downgradeInjectable`, `UpgradeComponent`, and `UpgradeModule` imported from `@angular/upgrade`. Instead use the new versions in `@angular/upgrade/static` _Search:_ `downgradeComponent`, `downgradeInjectable`, `UpgradeComponent`, `UpgradeModule`
- **Animations in Core** (medium)  If you import any animations services or tools from @angular/core, you should import them from @angular/animations
- **ngOutletContext** (advanced)  Replace `ngOutletContext` with `ngTemplateOutletContext`. _Search:_ `ngOutletContext`, `ngTemplateOutletContext`
- **collectionChangeRecord** (advanced)  Replace `CollectionChangeRecord` with `IterableChangeRecord` _Search:_ `CollectionChangeRecord`, `IterableChangeRecord`
- **Renderer** (advanced)  Anywhere you use Renderer, now use Renderer2
- **Router Query Params** (advanced)  If you use preserveQueryParams, instead use queryParamsHandling

<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Work through the generated checklist first (`coverage.mjs --hop 4`). These are the items that need judgment or that the guide only mentions in passing.

1. Install `@angular/animations@^4.0.0` next to the other `@angular/*@^4.0.0` packages. Move every animation symbol (`trigger`, `state`, `style`, `animate`, `transition`, `keyframes`, `group`, `sequence`) from `@angular/core` to `@angular/animations`. Search: `rg "from '@angular/core'" -g "*.ts" | rg "trigger|animate|transition"`.
2. Import `BrowserAnimationsModule` (or `NoopAnimationsModule` in tests) in every module that bootstraps an app that uses animations.
3. Rename `<template>` to `<ng-template>`. Search: `rg "<template[\s>]" -g "*.html" -g "*.ts"`.
4. Replace `OpaqueToken` with `InjectionToken<T>`, `extends OnInit` with `implements OnInit`, and `ngOutletContext` with `ngTemplateOutletContext`.

## Deprecations to clear before the next hop

- `Renderer` (use `Renderer2`)
- `OpaqueToken`
- `preserveQueryParams` (use `queryParamsHandling`)
- Deep imports of private (`ɵ`) symbols

## Ecosystem notes

- Angular CLI 1.x uses `.angular-cli.json`; it moves to `angular.json` only in the v5→v6 hop.
- UNVERIFIED: which Material beta matches Angular 4. Pin the version the project already resolves and leave Material alone until v5/v6.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop 4`.

| Symptom | Cause | Fix |
|---|---|---|
| Runtime error about a synthetic property such as `@fade` | `BrowserAnimationsModule` not imported | Import it in the root module |
| `Cannot find module '@angular/animations'` | Package not installed | Install it at the same version as `@angular/core` |

## Extra verification for this hop

- AoT production build with the CLI 1.x command recorded in the baseline (`ng build --prod`).
- Click through every animated route once.

## Sources

- https://angular.dev/update-guide?v=2.0-4.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
- https://github.com/angular/angular/blob/main/CHANGELOG.md
