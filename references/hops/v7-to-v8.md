# Angular v7 to v8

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

Themes: `@ViewChild`/`@ContentChild` get an explicit `static` flag (migration `migration-v8-static-queries`), lazy routes move from string `loadChildren` to dynamic `import()`, and differential loading starts (ES2015 and ES5 bundles chosen by browserslist). The Sass compiler moves to Dart Sass. Ivy is available as an opt-in preview; **do not** enable it here. **Risk: medium.**

## Generated data

<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->

### Requirements

| | Range | Source |
|---|---|---|
| Node.js | ^10.9.0 | angular.dev/reference/versions (npm engines: n/a) |
| TypeScript | >=3.4.2 <3.6.0 | angular.dev/reference/versions (compiler-cli peer: >=3.4 <3.6) |
| RxJS | ^6.4.0 | angular.dev/reference/versions |
| zone.js | ~0.9.1 | @angular/core peerDependencies |
| Angular CLI | 8.3.29 | npm / versions table |

Latest patches: core 8.2.14, cli 8.3.29, material 8.2.3, @ngrx/store 8.6.1.
Nx for Angular 8: ^8.0.0 → >=8.7.0 <=8.12.2 (recommended 8.12.2).

### Commands

- `ng update @angular/core@8 @angular/cli@8`
- (material) `ng update @angular/material@8`

### Automatic migrations shipped with the update

**@angular/core**

- `migration-v8-move-document` (8-beta) — Migrates DOCUMENT Injection token from platform-browser imports to common import
- `migration-v8-static-queries` (8-beta) — Migrates ViewChild and ContentChild to explicit query timing
- `migration-v8-template-local-variables` (8-beta) — Warns developers if values are assigned to template variables

**@schematics/angular (via @angular/cli)**

- `migration-07` (8.0.0-beta.12) — Update an Angular CLI project to version 8.
- `migration-08` (8.0.0-beta.14) — Update an Angular CLI project to version 8.

**@angular/material**

- `migration-v8` (8-beta) — Updates Angular Material to v8

**@ngrx/store**

- `ngrx-store-migration-02` (8-beta) — The road to v8 beta
- `ngrx-store-migration-03` (8-rc.1) — The road to v8 RC

### Update guide checklist

From angular.dev/update-guide data (401 steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].

#### Before the update (5)

- **Renderer** (advanced)  Anywhere you use Renderer, now use Renderer2
- **Http** (basic)  If you use the legacy `HttpModule` and the `Http` service, switch to `HttpClientModule` and the `HttpClient` service. HttpClient simplifies the default ergonomics (you don't need to map to JSON anymore) and now supports typed return values and interceptors. Read more on [angular.dev](https://angular.dev/guide/http). _Search:_ `HttpModule`, `Http`, `HttpClientModule`, `HttpClient`
- **remove rxjs-compat** (medium)  Once you and all of your dependencies have updated to RxJS 6, remove `rxjs-compat`. _Search:_ `rxjs-compat`
- **use files instead of versionedFiles** (medium)  If you use the Angular Service worker, migrate any `versionedFiles` to the `files` array. The behavior is the same. _Search:_ `versionedFiles`, `files`
- **v7 material deprecations** (advanced) [material] Stop using `matRippleSpeedFactor` and `baseSpeedFactor` for ripples, using Animation config instead. _Search:_ `matRippleSpeedFactor`, `baseSpeedFactor`

#### During the update (12)

- **v8 update@800** (basic) [windows] Update to version 8 of the core framework and CLI by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@8 update @angular/cli@8 @angular/core@8"` in your terminal and review and commit the changes.
- **v8 update@800** (basic) [windows] Update to version 8 of the core framework and CLI by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@8 update @angular/cli@8 @angular/core@8"` in your terminal and review and commit the changes.
- **use ::ng-deep instead of /deep/** (basic)  Replace `/deep/` with `::ng-deep` in your styles, [read more about angular component styles and ::ng-deep](https://angular.io/guide/component-styles#deprecated-deep--and-ng-deep). `/deep/` and `::ng-deep` both are deprecated but using `::ng-deep` is preferred until the shadow-piercing descendant combinator is [removed from browsers and tools](https://chromestatus.com/feature/5045542597951488) completely.
- **TypeScript 3.4** (basic)  Angular now uses TypeScript 3.4, [read more about errors that might arise from improved type checking](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-4.html).
- **node 10** (basic)  Make sure you are using [Node 10 or later](https://www.hostingadvice.com/how-to/update-node-js-latest-version/).
- **Differential Loading** (basic)  The CLI's build command now automatically creates a modern ES2015 build with minimal polyfills and a compatible ES5 build for older browsers, and loads the appropriate file based on the browser.  You may opt-out of this change by setting your `target` back to `es5` in your `tsconfig.json`. Learn more on [angular.io](https://angular.io/guide/deployment#differential-loading). _Search:_ `target`, `tsconfig.json`
- **CLI Telemetry** (basic)  When using new versions of the CLI, you will be asked if you want to opt-in to share your CLI usage data. You can also add your own Google Analytics account. This lets us make better decisions about which CLI features to prioritize, and measure the impact of our improvements. Learn more on [angular.io](https://angular.io/analytics).
- **static query timing** (basic)  If you use `ViewChild` or `ContentChild`, we're updating the way we resolve these queries to give developers more control. You must now specify that change detection should run before results are set. Example: `@ContentChild('foo', {static: false}) foo !: ElementRef;`. `ng update` will update your queries automatically, but it will err on the side of making your queries `static` for compatibility. Learn more on [angular.io](https://angular.io/guide/static-query-migration). _Search:_ `ViewChild`, `ContentChild`, `static`
- **v8 material update@800** (basic) [material] [windows] Update Angular Material to version 8 by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@8 update @angular/material@8"` in your terminal.
- **v8 material update@800** (basic) [material] [windows] Update Angular Material to version 8 by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@8 update @angular/material@8"` in your terminal.
- **node-sass** (advanced)  We have switched from the native Sass compiler to the JavaScript compiler. To switch back to the native version, install it as a devDependency: `npm install node-sass --save-dev`.
- **schematics async** (advanced)  If you are building your own Schematics, they have previously been *potentially* asynchronous. As of 8.0, all schematics will be asynchronous.

#### After the update (5)

- **deep imports** (basic) [material] Instead of importing from `@angular/material`, you should import deeply from the specific component. E.g. `@angular/material/button`. `ng update` will do this automatically for you. _Search:_ `@angular/material`, `@angular/material/button`
- **new loadChildren** (basic)  For lazy loaded modules via the router, make sure you are [using dynamic imports](https://angular.io/guide/deprecations#loadchildren-string-syntax). Importing via string is removed in v9. `ng update` should take care of this automatically. Learn more on [angular.io](https://angular.io/guide/deprecations#loadchildren-string-syntax).
- **platform deprecated** (advanced)  We are deprecating support for `@angular/platform-webworker`, as it has been incompatible with the CLI. Running Angular's rendering architecture in a web worker did not meet developer needs. You can still use web workers with Angular. Learn more in our [web worker guide](https://v9.angular.io/guide/web-worker). If you have use cases where you need this, let us know at devrel@angular.io! _Search:_ `@angular/platform-webworker`
- **wtf** (advanced)  Support for web tracing framework in Angular was deprecated in version 8. You should stop using any of the `wtf*` APIs. To do performance tracing, we recommend using [browser performance tools](https://developer.chrome.com/docs/lighthouse/performance/user-timings). _Search:_ `wtf*`
- **es5browser** (medium)  Remove any `es5BrowserSupport` flags in your `angular.json` and set your `target` to `es2015` in your `tsconfig.json`. Angular now uses your browserslist to determine if an ES5 build is needed. `ng update` will migrate you automatically. _Search:_ `es5BrowserSupport`, `angular.json`, `target`, `es2015`

<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Work through the generated checklist first (`coverage.mjs --hop 8`). These are the items that need judgment or that the guide only mentions in passing.

1. Review every `static: true` the query migration added. `static: true` means the query resolves before change detection, so the value is available in `ngOnInit`. A wrong choice gives `undefined` at runtime. Search: `rg "static: (true|false)" -g "*.ts"`.
2. Change `loadChildren: './x/x.module#XModule'` to `loadChildren: () => import('./x/x.module').then(m => m.XModule)`. Search: `rg "loadChildren: *['\"]"`.
3. Material: import from the entry point of each component (`@angular/material/button`), not from `@angular/material`.
4. Check `browserslist` because it now decides whether an ES5 bundle is built.

## Deprecations to clear before the next hop

- String `loadChildren`
- Root `@angular/material` imports
- `@angular/platform-webworker`
- `wtf*` tracing APIs

## Ecosystem notes

- NgRx: `ngrx-store-migration-02`, `ngrx-store-migration-03`.
- Material: `migration-v8`.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop 8`.

| Symptom | Cause | Fix |
|---|---|---|
| `Cannot read property of undefined` in `ngOnInit` for a `@ViewChild` | Query should be `static: true` | Change the flag; add a test |
| Sass compile errors after update | Dart Sass is stricter than node-sass | Fix the stylesheet; do not pin node-sass without approval |

## Extra verification for this hop

- Load each lazy route once (e2e or manual smoke).
- Check both differential bundles if ES5 is still targeted.

## Sources

- https://angular.dev/update-guide?v=7.0-8.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
- https://github.com/angular/angular/blob/main/CHANGELOG.md
- https://github.com/angular/angular-cli/blob/main/CHANGELOG.md
- https://v8.angular.io/guide/static-query-migration
