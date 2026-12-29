# Angular v5 to v6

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

First hop with `ng update`. CLI 6 replaces `.angular-cli.json` with `angular.json`, and RxJS 6 changes import paths and removes prototype-patched operators. **Risk: high** in codebases that use RxJS heavily. `rxjs-compat` is the bridge: update with it, go green, then remove it as a separate step.

## Generated data

<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->

### Requirements

| | Range | Source |
|---|---|---|
| Node.js | ^8.9.0 | angular.dev/reference/versions (npm engines: n/a) |
| TypeScript | >=2.7.2 <3.0.0 | angular.dev/reference/versions (compiler-cli peer: >=2.7.2 <2.10) |
| RxJS | ^6.0.0 | angular.dev/reference/versions |
| zone.js | ~0.8.26 | @angular/core peerDependencies |
| Angular CLI | 6.2.9 | npm / versions table |

Latest patches: core 6.1.10, cli 6.2.9, material 6.4.7, @ngrx/store 6.1.2.

### Commands

- `ng update @angular/core@6 @angular/cli@6`
- (material) `ng update @angular/material@6`

### Automatic migrations shipped with the update

**@angular/material**

- `migration-01` (6.0.0-rc.12) — Updates Angular Material from v5 to v6

### Update guide checklist

From angular.dev/update-guide data (401 steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].

#### Before the update (10)

- **Dynamic ngUpgrade** (basic) [ngUpgrade] Replace `downgradeComponent`, `downgradeInjectable`, `UpgradeComponent`, and `UpgradeModule` imported from `@angular/upgrade`. Instead use the new versions in `@angular/upgrade/static` _Search:_ `downgradeComponent`, `downgradeInjectable`, `UpgradeComponent`, `UpgradeModule`
- **Animations in Core** (medium)  If you import any animations services or tools from @angular/core, you should import them from @angular/animations
- **ngOutletContext** (advanced)  Replace `ngOutletContext` with `ngTemplateOutletContext`. _Search:_ `ngOutletContext`, `ngTemplateOutletContext`
- **collectionChangeRecord** (advanced)  Replace `CollectionChangeRecord` with `IterableChangeRecord` _Search:_ `CollectionChangeRecord`, `IterableChangeRecord`
- **Renderer** (advanced)  Anywhere you use Renderer, now use Renderer2
- **Router Query Params** (advanced)  If you use preserveQueryParams, instead use queryParamsHandling
- **Http** (basic)  If you use the legacy `HttpModule` and the `Http` service, switch to `HttpClientModule` and the `HttpClient` service. HttpClient simplifies the default ergonomics (you don't need to map to JSON anymore) and now supports typed return values and interceptors. Read more on [angular.dev](https://angular.dev/guide/http). _Search:_ `HttpModule`, `Http`, `HttpClientModule`, `HttpClient`
- **DOCUMENT in @angular/platform-browser** (advanced)  If you use DOCUMENT from @angular/platform-browser, you should start to import this from @angular/common
- **ReflectiveInjector** (advanced)  Anywhere you use ReflectiveInjector, now use StaticInjector
- **Whitespace** (medium)  Choose a value of `off` for `preserveWhitespaces` in your `tsconfig.json` under the `angularCompilerOptions` key to gain the benefits of this setting, which was set to `off` by default in v6. _Search:_ `preserveWhitespaces`, `tsconfig.json`, `angularCompilerOptions`

#### During the update (12)

- **node 8** (basic)  Make sure you are using [Node 8 or later](https://www.hostingadvice.com/how-to/update-node-js-latest-version/)
- **Update to CLI v6@600** (basic) [windows] Update your Angular CLI, and migrate the configuration to the [new angular.json format](https://github.com/angular/angular-cli/wiki/angular-workspace) by running the following:<br/><br/>`cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@6 update @angular/cli@6 @angular/core@6"`<br/>
- **Update to CLI v6@600** (basic) [windows] Update your Angular CLI, and migrate the configuration to the [new angular.json format](https://github.com/angular/angular-cli/wiki/angular-workspace) by running the following:<br/><br/>`cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@6 update @angular/cli@6 @angular/core@6"`<br/>
- **cli v6 scripts** (medium)  Update any `scripts` you may have in your `package.json` to use the latest Angular CLI commands. All CLI commands now use two dashes for flags (eg `ng build --prod --source-map`) to be POSIX compliant. _Search:_ `scripts`, `package.json`
- **Update to Angular v6@600** (basic) [windows] Update all of your Angular framework packages to v6, and the correct version of RxJS and TypeScript.<br/><br/>`cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@6 update @angular/cli@6 @angular/core@6"`<br/><br/>After the update, TypeScript and RxJS will more accurately flow types across your application, which may expose existing errors in your application's typings
- **Update to Angular v6@600** (basic) [windows] Update all of your Angular framework packages to v6, and the correct version of RxJS and TypeScript.<br/><br/>`cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@6 update @angular/cli@6 @angular/core@6"`<br/><br/>After the update, TypeScript and RxJS will more accurately flow types across your application, which may expose existing errors in your application's typings
- **forms v6** (advanced)  In Angular Forms, `AbstractControl#statusChanges` now emits an event of `PENDING` when you call `AbstractControl#markAsPending`. Ensure that if you are filtering or checking events from `statusChanges` that you account for the new event when calling `markAsPending`. _Search:_ `PENDING`, `statusChanges`, `markAsPending`
- **animations timing** (advanced)  If you use totalTime from an `AnimationEvent` within a disabled Zone, it will no longer report a time of 0. To detect if an animation event is reporting a disabled animation then the `event.disabled` property can be used instead. _Search:_ `AnimationEvent`, `event.disabled`
- **ngModelChange order** (medium)  ngModelChange is now emitted after the value/validity is updated on its control instead of before to better match expectations. If you rely on the order of these events, you will need to begin tracking the old value in your component.
- **Update Dependencies for v6@600** (basic) [material] [windows] Update Angular Material to the latest version.<br/><br/>`cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@6 update @angular/material@6"`<br/><br/>This will also automatically migrate deprecated APIs.
- **Update Dependencies for v6@600** (basic) [material] [windows] Update Angular Material to the latest version.<br/><br/>`cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@6 update @angular/material@6"`<br/><br/>This will also automatically migrate deprecated APIs.
- **strictPropertyInitializer** (medium)  If you have TypeScript configured to be strict (if you have set `strict` to `true` in your `tsconfig.json` file), update your `tsconfig.json` to disable `strictPropertyInitialization` or move property initialization from `ngOnInit` to your constructor. You can learn more about this flag on the [TypeScript 2.7 release notes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-2-7.html#strict-class-initialization). _Search:_ `strict`, `true`, `tsconfig.json`, `strictPropertyInitialization`

#### After the update (3)

- **ngModel on form control** (advanced)  Support for using the ngModel input property and ngModelChange event with reactive form directives has been deprecated in v6 and removed in v7.
- **update to RxJS 6** (basic)  Remove deprecated RxJS 5 features using [rxjs-tslint auto update rules](https://github.com/ReactiveX/rxjs-tslint)<br/><br/>For most applications this will mean running the following two commands:<br/><br/>`npx rxjs-tslint`<br/>`rxjs-5-to-6-migrate -p src/tsconfig.app.json` _Search:_ `rxjs-5-to-6-migrate -p src/tsconfig.app.json`
- **remove rxjs-compat** (medium)  Once you and all of your dependencies have updated to RxJS 6, remove `rxjs-compat`. _Search:_ `rxjs-compat`

<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Work through the generated checklist first (`coverage.mjs --hop 6`). These are the items that need judgment or that the guide only mentions in passing.

1. Install CLI 6 locally, then run `ng update @angular/cli` so the workspace file is migrated to `angular.json`. Commit this step on its own.
2. Run `ng update @angular/core`, which brings RxJS 6 and TypeScript. Keep `rxjs-compat` installed until the gate is green.
3. Remove RxJS 5 patterns: `import 'rxjs/add/operator/...'`, `Observable.of/from/throw`, chained operators. Use `pipe()` and functions from `rxjs` and `rxjs/operators`. Search: `rg "rxjs/add/|Observable\.(of|from|throw|timer|interval)\(|rxjs/Observable"`. The guide points to the `rxjs-tslint` auto-update rules. They are a third-party tool: run them only with approval.
4. Remove `rxjs-compat` when the search above returns nothing and no dependency needs it (`npm ls rxjs-compat`). Then run the gate again.
5. Update `package.json` scripts to the CLI 6 command syntax (double-dash flags).

## Deprecations to clear before the next hop

- `rxjs-compat` (temporary)
- `ngModel` with reactive form directives (deprecated in v6)

## Ecosystem notes

- Material: `migration-01` runs with `ng update @angular/material`.
- NgRx 6 needs RxJS 6. Update NgRx in the same hop, after core is green.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop 6`.

| Symptom | Cause | Fix |
|---|---|---|
| `Property 'map' does not exist on type 'Observable'` | Patched operators were removed | Use `pipe(map(...))` |
| `Cannot find module 'rxjs/Observable'` | Import path changed | Import from `rxjs`; keep `rxjs-compat` only as a bridge |

## Extra verification for this hop

- `npm ls rxjs-compat` is empty before the hop is marked green, or an approved exception is logged.

## Sources

- https://angular.dev/update-guide?v=5.0-6.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
- https://github.com/angular/angular/blob/main/CHANGELOG.md
- https://github.com/angular/angular-cli/blob/main/CHANGELOG.md
- https://github.com/ReactiveX/rxjs/blob/6.x/MIGRATION.md
