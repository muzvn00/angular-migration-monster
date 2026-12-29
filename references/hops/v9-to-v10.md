# Angular v9 to v10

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

TypeScript 3.9, `tslib` 2, `.browserslistrc`, warnings for CommonJS dependencies and an error for undecorated classes that use Angular features. **Risk: low to medium.**

## Generated data

<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->

### Requirements

| | Range | Source |
|---|---|---|
| Node.js | ^10.13.0 \|\| ^12.11.0 | angular.dev/reference/versions (npm engines: n/a) |
| TypeScript | >=3.9.0 <4.1.0 | angular.dev/reference/versions (compiler-cli peer: >=3.9 <4.1) |
| RxJS | ^6.5.3 | angular.dev/reference/versions |
| zone.js | ~0.10.3 | @angular/core peerDependencies |
| Angular CLI | 10.2.4 | npm / versions table |

Latest patches: core 10.2.5, cli 10.2.4, material 10.2.7, @ngrx/store 10.1.2.
Nx for Angular 10: ^10.0.0 → >=9.7.0 <=10.4.15 (recommended 10.4.15).

### Commands

- `ng update @angular/core@10 @angular/cli@10 --create-commits`
- (material) `ng update @angular/material@10 --create-commits`

### Automatic migrations shipped with the update

**@angular/core**

- `migration-v10-missing-injectable` (10.0.0-beta) — Missing @Injectable and incomplete provider definition migration. As of Angular 9, enforcement of @Injectable decorators for DI is a bit stricter and incomplete provider definitions behave differently. Read more about this here: https://v9.angular.io/guide/migration-injectable
- `migration-v10-module-with-providers` (10.0.0-beta) — ModuleWithProviders migration. As of Angular 10, the ModuleWithProviders type requires a generic. This migration adds the generic where it is missing. Read more about this here: https://v10.angular.io/guide/migration-module-with-providers
- `migration-v10-undecorated-classes-with-decorated-fields` (10.0.0-beta) — Undecorated classes with Angular features migration. In version 10, classes that use Angular features and do not have an Angular decorator are no longer supported. Read more about this here: https://v10.angular.io/guide/migration-undecorated-classes

**@schematics/angular (via @angular/cli)**

- `tslint-version-6` (10.0.0-beta.0) — Update tslint to version 6 and adjust rules to maintain existing behavior.
- `rename-browserslist-config` (10.0.0-beta.0) — Update Browserslist configuration file name to '.browserslistrc' from deprecated 'browserslist'.
- `remove-es5-browser-support-option` (10.0.0-beta.2) — Remove deprecated 'es5BrowserSupport' browser builder option. The inclusion for ES5 polyfills will be determined from the browsers listed in the browserslist configuration.
- `schematic-options-10` (10.0.0-beta.2) — Replace deprecated and removed 'styleext' and 'spec' Angular schematic options with 'style' and 'skipTests', respectively.
- `update-angular-config` (10.0.0-beta.6) — Remove deprecated options from 'angular.json' that are no longer present in v10.
- `tslint-add-deprecation-rule` (10.0.0-beta.7) — Add the tslint deprecation rule to tslint JSON configuration files.
- `update-libraries-tslib` (10.0.0-beta.7) — Update library projects to use tslib version 2 as a direct dependency. Read more about this here: https://v10.angular.io/guide/migration-update-libraries-tslib
- `update-workspace-dependencies` (10.0.0-rc.2) — Update workspace dependencies to match a new v10 project.
- `update-module-and-target-compiler-options` (10.0.1) — Update 'module' and 'target' TypeScript compiler options. Read more about this here: https://v10.angular.io/guide/migration-update-module-and-target-compiler-options
- `remove-solution-style-tsconfig` (10.1.0-next.5) — Removing "Solution Style" TypeScript configuration file support.

**@angular/material**

- `migration-v10` (10.0.0-0) — Updates Angular Material to v10

### Update guide checklist

From angular.dev/update-guide data (401 steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].

#### Before the update (7)

- **debug** (medium)  With Angular 9 Ivy is now the default rendering engine, for any compatibility problems that might arise, read the [Ivy compatibility guide](https://v9.angular.io/guide/ivy-compatibility).
- **ivy i18n** (basic)  Angular 9 introduced a global `$localize()` function that needs to be loaded if you depend on Angular's internationalization (i18n). Run `ng add @angular/localize` to add the necessary packages and code modifications. Consult the [$localize Global Import Migration guide](https://v9.angular.io/guide/migration-localize) to learn more about the changes. _Search:_ `$localize()`
- **entryComponents** (medium)  In your application projects, you can remove `entryComponents` NgModules and any uses of `ANALYZE_FOR_ENTRY_COMPONENTS`. They are no longer required with the Ivy compiler and runtime. You may need to keep these if building a library that will be consumed by a View Engine application. _Search:_ `entryComponents`, `ANALYZE_FOR_ENTRY_COMPONENTS`
- **testbed-get** (medium)  If you use `TestBed.get`, you should instead use `TestBed.inject`. This new method has the same behavior, but is type safe. _Search:_ `TestBed.get`, `TestBed.inject`
- **$localize** (medium)  If you use [Angular's i18n support](https://angular.io/guide/i18n), you will need to begin using `@angular/localize`. Learn more about the [$localize Global Import Migration](https://v9.angular.io/guide/migration-localize). _Search:_ `@angular/localize`
- **classes-without-decorators** (medium)  In version 10, classes that use Angular features and do not have an Angular decorator are no longer supported.  [Read more](https://v10.angular.io/guide/migration-undecorated-classes).  `ng update` will migrate you automatically.
- **injectable-definitions** (medium)  As of Angular 9, enforcement of @Injectable decorators for DI is stricter and incomplete provider definitions behave differently. [Read more](https://v9.angular.io/guide/migration-injectable). `ng update` will migrate you automatically.

#### During the update (18)

- **v10 Node.js 12** (basic)  Make sure you are using [Node 12 or later](https://nodejs.org/dist/latest-v12.x/).
- **ng update v10** (basic)  Run `npx @angular/cli@10 update @angular/core@10 @angular/cli@10` which should bring you to version 10 of Angular.
- **update @angular/material@1000** (basic) [material] Run `npx @angular/cli@10 update @angular/material@10`.
- **browserlist** (basic)  New projects use the filename `.browserslistrc` instead of `browserslist`. `ng update` will migrate you automatically. _Search:_ `.browserslistrc`, `browserslist`
- **v10-versions** (medium)  Angular now requires `tslint` v6, `tslib` v2, and [TypeScript 3.9](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-9.html). `ng update` will migrate you automatically. _Search:_ `tslint`, `tslib`
- **styleext** (advanced)  Stop using `styleext` or `spec` in your Angular schematics. `ng update` will migrate you automatically. _Search:_ `styleext`, `spec`
- **closure-jsdoc-comments** (advanced)  Angular's npm packages no longer contain jsdoc comments, which are necessary for use with closure compiler (extremely uncommon). This support was experimental and only worked in some use cases. There will be an alternative recommended path announced shortly.
- **forms-number-input** (medium)  If you use Angular forms, inputs of type `number` no longer listen to [change events](https://developer.mozilla.org/docs/Web/API/HTMLElement/change_event) (this events are not necessarily fired for each alteration the value), instead listen for an [input events](https://developer.mozilla.org/docs/Web/API/HTMLElement/input_event). _Search:_ `number`
- **forms-length-input** (medium)  For Angular forms validation, the `minLength` and `maxLength` validators now verify that the form control's value has a numeric length property, and only validate for length if that's the case. _Search:_ `minLength`, `maxLength`
- **esm5-bundles** (medium)  The [Angular Package Format](https://angular.dev/tools/libraries/angular-package-format) has been updated to remove `esm5` and `fesm5` formats. These are no longer distributed in our npm packages. If you don't use the CLI, you may need to downlevel Angular code to ES5 yourself. _Search:_ `esm5`, `fesm5`
- **console-errors** (medium)  Warnings about unknown elements are now logged as errors. This won't break your app, but it may trip up tools that expect nothing to be logged via `console.error`. _Search:_ `console.error`
- **router-resolver-empty** (advanced)  Any resolver which returns `EMPTY` will cancel navigation. If you want to allow navigation to continue, you will need to update the resolvers to emit some value, (i.e. `defaultIfEmpty(...)`, `of(...)`, etc). _Search:_ `EMPTY`, `defaultIfEmpty(...)`, `of(...)`
- **sw-vary-headers** (advanced)  If you use the Angular service worker and rely on resources with [Vary](https://developer.mozilla.org/docs/Web/HTTP/Headers/Vary) headers, these headers are now ignored to avoid unpredictable behavior across browsers. To avoid this, [configure](https://angular.io/guide/service-worker-config) your service worker to avoid caching these resources.
- **expression-changed-after-checked-new** (medium)  You may see `ExpressionChangedAfterItHasBeenChecked` errors that were not detected before when using the `async` pipe. The error could previously have gone undetected because two `WrappedValues` are considered "equal" in all cases for the purposes of the check, even if their respective unwrapped values are not. In version 10, `WrappedValue` has been removed. _Search:_ `ExpressionChangedAfterItHasBeenChecked`, `async`, `WrappedValues`, `WrappedValue`
- **property-binding-change-detection** (advanced)  If you have a property binding such as `[val]=(observable | async).someProperty`, this will no longer trigger change detection if the value of `someProperty` is identical to the previous emit. If you rely on this, either manually subscribe and call `markForCheck` as needed or update the binding to ensure the reference changes. _Search:_ `someProperty`, `markForCheck`
- **day-periods-crossing-midnight** (advanced)  If you use either `formatDate()` or `DatePipe` and any of the `b` or `B` format codes, the logic has been updated so that it matches times that are within a day period that spans midnight, so it will now render the correct output, such as at `night` in the case of English. _Search:_ `formatDate()`, `DatePipe`, `night`
- **urlmatcher-null** (advanced)  If you use the `UrlMatcher`, the type now reflects that it could always return `null`. _Search:_ `UrlMatcher`, `null`
- **v10-more-details** (basic)  For more details about deprecations, automated migrations, and changes visit the [guide angular.io](https://v10.angular.io/guide/updating-to-version-10)

#### After the update (0)

- none

<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Work through the generated checklist first (`coverage.mjs --hop 10`). These are the items that need judgment or that the guide only mentions in passing.

1. Read the CommonJS warnings in the build output. Either replace the dependency with an ES module build or list it in `allowedCommonJsDependencies` with a reason in the log.
2. Check that `update-libraries-tslib` moved every library to `tslib` 2.
3. A resolver that returns `EMPTY` now cancels navigation (guide item). Search: `rg "EMPTY" -g "*resolver*.ts"`.

## Deprecations to clear before the next hop

- ES5 browser support option in `angular.json` (removed by migration)
- Solution-style tsconfig layout changes (migration `remove-solution-style-tsconfig`)

## Ecosystem notes

- TSLint 6 (`tslint-version-6`) is still supported here, but TSLint is deprecated upstream. Plan the angular-eslint conversion; see the v11→v12 hop.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop 10`.

| Symptom | Cause | Fix |
|---|---|---|
| `Class is using Angular features but is not decorated` | Undecorated base class | Add `@Directive()` (abstract) or `@Injectable()` |

## Extra verification for this hop

- Build output has no new CommonJS warnings without a logged reason.

## Sources

- https://angular.dev/update-guide?v=9.0-10.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
- https://github.com/angular/angular/blob/main/CHANGELOG.md
- https://github.com/angular/angular-cli/blob/main/CHANGELOG.md
