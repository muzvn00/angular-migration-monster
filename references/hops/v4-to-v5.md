# Angular v4 to v5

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

Still no `ng update`. Update the packages by hand. Themes: `HttpClient` replaces the old `Http` service, which is deprecated in v5. Pipes use CLDR locale data, so number, date and currency formats can change. `StaticInjector` replaces `ReflectiveInjector`. `preserveWhitespaces` can be turned off. **Risk: low to medium.** Changes in formatting output are the usual surprise.

## Generated data

<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->

### Requirements

| | Range | Source |
|---|---|---|
| Node.js | ^6.9.0 \|\| ^8.9.0 | angular.dev/reference/versions (npm engines: n/a) |
| TypeScript | >=2.4.2 <2.7.0 | angular.dev/reference/versions (compiler-cli peer: >=2.4.2 <2.7) |
| RxJS | ^5.5.0 | angular.dev/reference/versions |
| zone.js | ^0.8.4 | @angular/core peerDependencies |
| Angular CLI | 1.6.x \|\| 1.7.x | npm / versions table |

Latest patches: core 5.2.11, cli n/a, material 5.2.5, @ngrx/store 5.2.0.

### Commands

- `<pm add> @angular/{animations,common,compiler,compiler-cli,core,forms,http,platform-browser,platform-browser-dynamic,platform-server,router}@^5.0.0 typescript@2.4.2 rxjs@^5.5.2` — Before Angular CLI 6 there is no ng update. Install the Angular packages your project already uses at the new version, as the update guide shows.

### Automatic migrations shipped with the update

None published in migrations.json for this hop (before v8 the packages shipped no core migrations).

### Update guide checklist

From angular.dev/update-guide data (401 steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].

#### Before the update (13)

- **DefaultIterableDiffer** (advanced)  Stop using `DefaultIterableDiffer`, `KeyValueDiffers#factories`, or `IterableDiffers#factories` _Search:_ `DefaultIterableDiffer`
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

#### During the update (2)

- **i18n Pipe Change** (basic)  If you rely on the date, currency, decimal, or percent pipes, in 5 you will see minor changes to the format. For applications using locales other than en-us you will need to import it and optionally `locale_extended_fr` from `@angular/common/i18n_data/locale_fr` and registerLocaleData(local). _Search:_ `locale_extended_fr`, `@angular/common/i18n_data/locale_fr`
- **gendir** (advanced)  Do not rely on `gendir`, instead look at using `skipTemplateCodeGen`. [Read More](https://github.com/angular/angular/issues/19339#issuecomment-332607471) _Search:_ `gendir`, `skipTemplateCodeGen`

#### After the update (4)

- **Http** (basic)  If you use the legacy `HttpModule` and the `Http` service, switch to `HttpClientModule` and the `HttpClient` service. HttpClient simplifies the default ergonomics (you don't need to map to JSON anymore) and now supports typed return values and interceptors. Read more on [angular.dev](https://angular.dev/guide/http). _Search:_ `HttpModule`, `Http`, `HttpClientModule`, `HttpClient`
- **DOCUMENT in @angular/platform-browser** (advanced)  If you use DOCUMENT from @angular/platform-browser, you should start to import this from @angular/common
- **ReflectiveInjector** (advanced)  Anywhere you use ReflectiveInjector, now use StaticInjector
- **Whitespace** (medium)  Choose a value of `off` for `preserveWhitespaces` in your `tsconfig.json` under the `angularCompilerOptions` key to gain the benefits of this setting, which was set to `off` by default in v6. _Search:_ `preserveWhitespaces`, `tsconfig.json`, `angularCompilerOptions`

<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Work through the generated checklist first (`coverage.mjs --hop 5`). These are the items that need judgment or that the guide only mentions in passing.

1. Compare the screens that show dates, currency, decimals and percentages with the baseline. The i18n pipes changed format; see the guide item about pipes.
2. Plan the move from `Http`/`HttpModule` to `HttpClient`/`HttpClientModule`. It can wait until the next hop, but it must be done before v8 (the guide keeps it as an open item). Search: `rg "@angular/http"`.
3. Replace `ReflectiveInjector.resolveAndCreate` with `Injector.create`.
4. Import `DOCUMENT` from `@angular/common` instead of `@angular/platform-browser`.

## Deprecations to clear before the next hop

- `@angular/http` (removed later; move to `@angular/common/http`)
- `ReflectiveInjector`
- `DOCUMENT` from `@angular/platform-browser`

## Ecosystem notes

- RxJS 5.5 brings pipeable (lettable) operators. Starting to use them now makes the RxJS 6 hop smaller.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop 5`.

| Symptom | Cause | Fix |
|---|---|---|
| Unit tests fail on formatted dates or numbers | CLDR-based pipes | Update the expected strings after checking with the user that the new format is acceptable, or register the right locale data |

## Extra verification for this hop

- Formatting checks in every locale the app ships.

## Sources

- https://angular.dev/update-guide?v=4.0-5.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
- https://github.com/angular/angular/blob/main/CHANGELOG.md
