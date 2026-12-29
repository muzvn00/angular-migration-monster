# Angular v8 to v9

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

**Landmark: Ivy becomes the default compiler and runtime.** View Engine libraries in node_modules are compiled to Ivy by `ngcc`. `$localize` replaces the old i18n runtime. Many migrations add missing decorators. The guide asks for two commands: first the latest v8, then v9. **Risk: high.** Most failures come from third-party libraries and from code that relied on View Engine behavior.

## Generated data

<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->

### Requirements

| | Range | Source |
|---|---|---|
| Node.js | ^10.13.0 \|\| ^12.11.0 | angular.dev/reference/versions (npm engines: n/a) |
| TypeScript | >=3.6.0 <3.9.0 | angular.dev/reference/versions (compiler-cli peer: >=3.6 <3.9) |
| RxJS | ^6.5.3 | angular.dev/reference/versions |
| zone.js | ~0.10.3 | @angular/core peerDependencies |
| tslib | ^1.10.0 | @angular/core peerDependencies |
| Angular CLI | 9.1.15 | npm / versions table |

Latest patches: core 9.1.13, cli 9.1.15, material 9.2.4, @ngrx/store 9.2.1.
Nx for Angular 9: ^9.0.0 → >=8.12.4 <=9.6.0 (recommended 9.6.0).

### Commands

- `ng update @angular/core@9 @angular/cli@9 --create-commits`
- (material) `ng update @angular/material@9 --create-commits`

### Automatic migrations shipped with the update

**@angular/core**

- `migration-v9-renderer-to-renderer2` (9.0.0-beta) — Renderer to Renderer2 migration. As of Angular 9, the Renderer class is no longer available. Renderer2 should be used instead. Read more about this here: https://v9.angular.io/guide/migration-renderer
- `migration-v9-missing-injectable` (9.0.0-beta) — Missing @Injectable and incomplete provider definition migration. In Angular 9, enforcement of @Injectable decorators for DI is a bit stricter and incomplete provider definitions behave differently. Read more about this here: https://v9.angular.io/guide/migration-injectable
- `migration-v9-undecorated-classes-with-di` (9.0.0-beta) — Undecorated classes with DI migration. As of Angular 9, it is no longer supported to use Angular DI on a class that does not have an Angular decorator. Read more about this here: https://v9.angular.io/guide/migration-undecorated-classes
- `migration-v9-undecorated-classes-with-decorated-fields` (9.0.0-beta) — Undecorated classes with decorated fields migration. As of Angular 9, it is no longer supported to have Angular field decorators on a class that does not have an Angular decorator. Read more about this here: https://v9.angular.io/guide/migration-undecorated-classes
- `migration-v9-dynamic-queries` (9-beta) — Static flag migration. Removes the `static` flag from dynamic queries. As of Angular 9, the "static" flag defaults to false and is no longer required for your view and content queries. Read more about this here: https://v9.angular.io/guide/migration-dynamic-flag
- `migration-v9-module-with-providers` (9.0.0-beta) — ModuleWithProviders migration. In Angular 9, the ModuleWithProviders type without a generic has been deprecated. This migration adds the generic where it is missing. Read more about this here: https://v9.angular.io/guide/migration-module-with-providers

**@schematics/angular (via @angular/cli)**

- `workspace-version-9` (9.0.0-beta.0) — Angular Workspace migration. Update an Angular CLI workspace to version 9.
- `lazy-loading-syntax` (9.0.0-next.6) — Lazy loading syntax migration. Update lazy loading syntax to use dynamic imports.
- `schematic-options-9` (9.0.2) — Replace deprecated 'styleext' and 'spec' Angular schematic options.

**@angular/material**

- `migration-v9` (9.0.0-0) — Updates Angular Material to v9

### Update guide checklist

From angular.dev/update-guide data (401 steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].

#### Before the update (6)

- **Renderer** (advanced)  Anywhere you use Renderer, now use Renderer2
- **deep imports** (basic) [material] Instead of importing from `@angular/material`, you should import deeply from the specific component. E.g. `@angular/material/button`. `ng update` will do this automatically for you. _Search:_ `@angular/material`, `@angular/material/button`
- **new loadChildren** (basic)  For lazy loaded modules via the router, make sure you are [using dynamic imports](https://angular.io/guide/deprecations#loadchildren-string-syntax). Importing via string is removed in v9. `ng update` should take care of this automatically. Learn more on [angular.io](https://angular.io/guide/deprecations#loadchildren-string-syntax).
- **platform deprecated** (advanced)  We are deprecating support for `@angular/platform-webworker`, as it has been incompatible with the CLI. Running Angular's rendering architecture in a web worker did not meet developer needs. You can still use web workers with Angular. Learn more in our [web worker guide](https://v9.angular.io/guide/web-worker). If you have use cases where you need this, let us know at devrel@angular.io! _Search:_ `@angular/platform-webworker`
- **wtf** (advanced)  Support for web tracing framework in Angular was deprecated in version 8. You should stop using any of the `wtf*` APIs. To do performance tracing, we recommend using [browser performance tools](https://developer.chrome.com/docs/lighthouse/performance/user-timings). _Search:_ `wtf*`
- **es5browser** (medium)  Remove any `es5BrowserSupport` flags in your `angular.json` and set your `target` to `es2015` in your `tsconfig.json`. Angular now uses your browserslist to determine if an ES5 build is needed. `ng update` will migrate you automatically. _Search:_ `es5BrowserSupport`, `angular.json`, `target`, `es2015`

#### During the update (18)

- **node 10.13** (basic)  Make sure you are using [Node 10.13 or later](https://www.hostingadvice.com/how-to/update-node-js-latest-version/).
- **cli v8 latest@900** (basic) [windows] Run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@8 update @angular/cli@8 @angular/core@8"` in your workspace directory to update to the latest 8.x version of `@angular/core` and `@angular/cli` and commit these changes. _Search:_ `@angular/core`, `@angular/cli`
- **cli v8 latest@900** (basic) [windows] Run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@8 update @angular/cli@8 @angular/core@8"` in your workspace directory to update to the latest 8.x version of `@angular/core` and `@angular/cli` and commit these changes. _Search:_ `@angular/core`, `@angular/cli`
- **create commits** (medium)  You can optionally pass the `--create-commits` (or `-C`) flag to [ng update](https://angular.io/cli/update) commands to create a git commit per individual migration.
- **ng update v9@900** (basic) [windows] Run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @angular/cli@9 @angular/core@9"` which should bring you to version 9 of Angular.
- **ng update v9@900** (basic) [windows] Run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @angular/cli@9 @angular/core@9"` which should bring you to version 9 of Angular.
- **typescript 3.8** (basic)  Your project has now been updated to TypeScript 3.8, read more about new compiler checks and errors that might require you to fix issues in your code in the [TypeScript 3.7](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-7.html) or [TypeScript 3.8](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-8.html) announcements.
- **update @angular/material@900** (basic) [material] [windows] Run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @angular/material@9"`.
- **update @angular/material@900** (basic) [material] [windows] Run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @angular/material@9"`.
- **update @nguniversal/hapi-engine@900** (advanced) [windows] If you use Angular Universal, run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @nguniversal/hapi-engine@9"` or `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @nguniversal/express-engine@9"` depending on the engine you use. This step may require the `--force` flag if any of your third-party dependencies have not updated the Angular version of their peer dependencies.
- **update @nguniversal/hapi-engine@900** (advanced) [windows] If you use Angular Universal, run `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @nguniversal/hapi-engine@9"` or `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@9 update @nguniversal/express-engine@9"` depending on the engine you use. This step may require the `--force` flag if any of your third-party dependencies have not updated the Angular version of their peer dependencies.
- **dependencies update** (basic)  If your project depends on other Angular libraries, we recommend that you consider updating to their latest version. In some cases this update might be required in order to resolve API incompatibilities. Consult `ng update` or `npm outdated` to learn about your outdated libraries.
- **ivy update** (basic)  During the update to version 9, your project was transformed as necessary via code migrations in order to remove any incompatible or deprecated API calls from your code base. You can now review these changes, and consult the [Updating to version 9 guide](https://v9.angular.io/guide/updating-to-version-9) to learn more about the changes.
- **stylesUpdate** (medium)  Bound CSS styles and classes previously were applied with a "last change wins" strategy, but now follow a defined precedence. Learn more about [Styling Precedence](https://angular.io/guide/attribute-binding#styling-precedence).
- **ModuleWithProviders** (advanced)  If you are a library author and you had a method returning `ModuleWithProviders`  (typically via a method named `forRoot()`), you will need to specify the generic type. Learn more [angular.io](https://v9.angular.io/guide/deprecations#modulewithproviders-type-without-a-generic) _Search:_ `ModuleWithProviders`, `forRoot()`
- **ngForm selector** (medium)  If you use `ngForm` element selector to create Angular Forms, you should instead use `ng-form`. _Search:_ `ngForm`, `ng-form`
- **typings compilation** (advanced)  We have updated the `tsconfig.app.json` to limit the files compiled. If you rely on other files being included in the compilation, such as a `typings.d.ts` file, you need to manually add it to the compilation. _Search:_ `tsconfig.app.json`, `typings.d.ts`
- **express-universal-server** (advanced)  If you use Angular Universal with  `@nguniversal/express-engine` or `@nguniversal/hapi-engine`, several backup files will be created. One of them for `server.ts`. If this file defers from the default one, you may need to copy some changes from the `server.ts.bak` to `server.ts` manually. _Search:_ `@nguniversal/express-engine`, `@nguniversal/hapi-engine`, `server.ts`, `server.ts.bak`

#### After the update (7)

- **debug** (medium)  With Angular 9 Ivy is now the default rendering engine, for any compatibility problems that might arise, read the [Ivy compatibility guide](https://v9.angular.io/guide/ivy-compatibility).
- **ivy i18n** (basic)  Angular 9 introduced a global `$localize()` function that needs to be loaded if you depend on Angular's internationalization (i18n). Run `ng add @angular/localize` to add the necessary packages and code modifications. Consult the [$localize Global Import Migration guide](https://v9.angular.io/guide/migration-localize) to learn more about the changes. _Search:_ `$localize()`
- **entryComponents** (medium)  In your application projects, you can remove `entryComponents` NgModules and any uses of `ANALYZE_FOR_ENTRY_COMPONENTS`. They are no longer required with the Ivy compiler and runtime. You may need to keep these if building a library that will be consumed by a View Engine application. _Search:_ `entryComponents`, `ANALYZE_FOR_ENTRY_COMPONENTS`
- **testbed-get** (medium)  If you use `TestBed.get`, you should instead use `TestBed.inject`. This new method has the same behavior, but is type safe. _Search:_ `TestBed.get`, `TestBed.inject`
- **$localize** (medium)  If you use [Angular's i18n support](https://angular.io/guide/i18n), you will need to begin using `@angular/localize`. Learn more about the [$localize Global Import Migration](https://v9.angular.io/guide/migration-localize). _Search:_ `@angular/localize`
- **classes-without-decorators** (medium)  In version 10, classes that use Angular features and do not have an Angular decorator are no longer supported.  [Read more](https://v10.angular.io/guide/migration-undecorated-classes).  `ng update` will migrate you automatically.
- **injectable-definitions** (medium)  As of Angular 9, enforcement of @Injectable decorators for DI is stricter and incomplete provider definitions behave differently. [Read more](https://v9.angular.io/guide/migration-injectable). `ng update` will migrate you automatically.

<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Work through the generated checklist first (`coverage.mjs --hop 9`). These are the items that need judgment or that the guide only mentions in passing.

1. Run the two-step update exactly as listed in the guide items: `ng update @angular/cli@8 @angular/core@8` first, then `ng update @angular/cli@9 @angular/core@9`. Each step gets its own commit and gate.
2. Look at the `ngcc` output on first build. Every package it fails on is a blocker: update that package to an Ivy-compatible version (`deps-check.mjs`) or ask the user. Adding `ngcc` to `postinstall` is the documented way to run it once per install.
3. If the project uses i18n: `ng add @angular/localize`. Then build each locale.
4. Read every change made by `migration-v9-undecorated-classes-with-di`, `migration-v9-missing-injectable` and `migration-v9-module-with-providers`. They are correct in most cases, but base classes shared between libraries need a human look.
5. Style and class bindings now follow a defined precedence (guide item). Check screens that bind `[class.x]` together with `[ngClass]`, or `[style.x]` together with `[ngStyle]`, on the same element.
6. Temporary escape hatch: `"enableIvy": false` in `angularCompilerOptions` keeps View Engine for this major only. Use it only with user approval, record it as an exception, and remove it before v12 (View Engine for apps ends in v13).

## Deprecations to clear before the next hop

- `entryComponents` (no longer needed with Ivy)
- `TestBed.get` (use `TestBed.inject`)
- `ANALYZE_FOR_ENTRY_COMPONENTS`
- Classes that use Angular features without a decorator (error in v10)

## Ecosystem notes

- Material: `migration-v9`. Universal: update `@nguniversal/*` to 9 with `ng update` (guide item).
- Libraries you publish: keep View Engine output (`enableIvy: false` for the library build) until v12; consumers on v8 cannot read Ivy output.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop 9`.

| Symptom | Cause | Fix |
|---|---|---|
| `ngcc` error for a package | Package is not compatible with Ivy | Update it, find an alternative, or ask the user; do not patch node_modules |
| `Generic type 'ModuleWithProviders<T>' requires 1 type argument(s)` | Library or app code without the generic | Add the type; for third-party code update the library |
| `$localize is not defined` | `@angular/localize` missing | `ng add @angular/localize` |
| Template type errors that View Engine did not report | Ivy type-checks templates more strictly | Fix the template; do not turn off `strictTemplates` without approval |

## Extra verification for this hop

- Bundle size compared with the baseline (Ivy usually shrinks it; a big growth points at a wrong configuration).
- Production build of each locale.
- Run the app once in a browser: a few View Engine behaviors only fail at runtime.

## Sources

- https://angular.dev/update-guide?v=8.0-9.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
- https://github.com/angular/angular/blob/main/CHANGELOG.md
- https://github.com/angular/angular-cli/blob/main/CHANGELOG.md
- https://v9.angular.io/guide/ivy-compatibility
- https://v9.angular.io/guide/migration-undecorated-classes
