# Angular v6 to v7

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

A quiet hop: TypeScript 3.1 and Node 10 support, CLI prompts and small visual changes in Material 7. **Risk: low.**

## Generated data

<!-- GENERATED:START (scripts/refresh-data.mjs; edits inside this block are overwritten) -->

### Requirements

| | Range | Source |
|---|---|---|
| Node.js | ^8.9.0 \|\| ^10.9.0 | angular.dev/reference/versions (npm engines: n/a) |
| TypeScript | >=3.1.3 <3.3.0 | angular.dev/reference/versions (compiler-cli peer: >=3.1.1 <3.3) |
| RxJS | ^6.0.0 | angular.dev/reference/versions |
| zone.js | ~0.8.26 | @angular/core peerDependencies |
| Angular CLI | 7.3.10 | npm / versions table |

Latest patches: core 7.2.16, cli 7.3.10, material 7.3.7, @ngrx/store 7.4.0.

### Commands

- `ng update @angular/core@7 @angular/cli@7`
- (material) `ng update @angular/material@7`

### Automatic migrations shipped with the update

**@schematics/angular (via @angular/cli)**

- `migration-02` (7.0.0-beta.0) — Update an Angular CLI project to version 7.
- `migration-03` (7.0.0-rc.0) — Update an Angular CLI project to version 7.
- `migration-04` (7.1.0-beta.0) — Update an Angular CLI project to version 7.
- `migration-05` (7.0.4) — Update an Angular CLI project to version 7.
- `migration-06` (7.0.3) — Update an Angular CLI project to version 7.

**@angular/material**

- `migration-v7` (7) — Updates Angular Material to v7

### Update guide checklist

From angular.dev/update-guide data (401 steps total). Every item must end as done or n/a with a reason (coverage.mjs). Conditions: [material], [ngUpgrade], [windows], [non-windows], [pwa].

#### Before the update (5)

- **Renderer** (advanced)  Anywhere you use Renderer, now use Renderer2
- **Http** (basic)  If you use the legacy `HttpModule` and the `Http` service, switch to `HttpClientModule` and the `HttpClient` service. HttpClient simplifies the default ergonomics (you don't need to map to JSON anymore) and now supports typed return values and interceptors. Read more on [angular.dev](https://angular.dev/guide/http). _Search:_ `HttpModule`, `Http`, `HttpClientModule`, `HttpClient`
- **ngModel on form control** (advanced)  Support for using the ngModel input property and ngModelChange event with reactive form directives has been deprecated in v6 and removed in v7.
- **update to RxJS 6** (basic)  Remove deprecated RxJS 5 features using [rxjs-tslint auto update rules](https://github.com/ReactiveX/rxjs-tslint)<br/><br/>For most applications this will mean running the following two commands:<br/><br/>`npx rxjs-tslint`<br/>`rxjs-5-to-6-migrate -p src/tsconfig.app.json` _Search:_ `rxjs-5-to-6-migrate -p src/tsconfig.app.json`
- **remove rxjs-compat** (medium)  Once you and all of your dependencies have updated to RxJS 6, remove `rxjs-compat`. _Search:_ `rxjs-compat`

#### During the update (7)

- **TypeScript 3.1** (basic)  Angular now uses TypeScript 3.1, read more about [any potential breaking changes](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-1.html).
- **Node 10** (basic)  Angular has now added support for [Node 10](https://nodejs.org/en/blog/release/v10.0.0/).
- **v7 update@700** (basic) [windows] Update to v7 of the core framework and CLI by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@7 update @angular/cli@7 @angular/core@7"` in your terminal.
- **v7 update@700** (basic) [windows] Update to v7 of the core framework and CLI by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@7 update @angular/cli@7 @angular/core@7"` in your terminal.
- **v7 material update@700** (basic) [material] [windows] Update Angular Material to v7 by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@7 update @angular/material@7"` in your terminal. You should test your application for sizing and layout changes.
- **v7 material update@700** (basic) [material] [windows] Update Angular Material to v7 by running `cmd /C "set "NG_DISABLE_VERSION_CHECK=1" && npx @angular/cli@7 update @angular/material@7"` in your terminal. You should test your application for sizing and layout changes.
- **v7 material changes** (medium) [material] If you use screenshot tests, you'll need to regenerate your screenshot golden files as many minor visual tweaks have landed.

#### After the update (2)

- **use files instead of versionedFiles** (medium)  If you use the Angular Service worker, migrate any `versionedFiles` to the `files` array. The behavior is the same. _Search:_ `versionedFiles`, `files`
- **v7 material deprecations** (advanced) [material] Stop using `matRippleSpeedFactor` and `baseSpeedFactor` for ripples, using Animation config instead. _Search:_ `matRippleSpeedFactor`, `baseSpeedFactor`

<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Work through the generated checklist first (`coverage.mjs --hop 7`). These are the items that need judgment or that the guide only mentions in passing.

1. Regenerate screenshot goldens if visual tests exist; Material 7 changed many small visual details (guide item).
2. Service worker: move `versionedFiles` to `files` in `ngsw-config.json`.

## Deprecations to clear before the next hop

- `matRippleSpeedFactor` / `baseSpeedFactor`
- `Http` service (still to move)

## Ecosystem notes

- Material: `migration-v7`.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop 7`.

| Symptom | Cause | Fix |
|---|---|---|
| Visual tests fail with small pixel differences | Material 7 visual tweaks | Review with the user, then update goldens in their own commit |

## Extra verification for this hop

- Visual test suite, if any.

## Sources

- https://angular.dev/update-guide?v=6.0-7.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
- https://github.com/angular/angular/blob/main/CHANGELOG.md
- https://github.com/angular/components/blob/main/CHANGELOG.md
