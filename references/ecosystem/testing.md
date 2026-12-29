# Testing tools

## Contents

- Rules
- Protractor
- Karma
- Jest
- Vitest
- Timing changes across hops
- Sources

## Rules

- The number of passing tests must not drop (gate rule). A test that cannot run on the new version is fixed, or the exception is approved and logged.
- Changing the test runner is not part of a hop. It is an optional step with its own gate, and the test count must stay the same before and after.

## Protractor

Protractor is end-of-life, and the CLI removed its builder in 19.0.0. Before the hop to v19:

1. Choose a replacement with the user (Playwright or Cypress are common; Angular does not prescribe one).
2. Port the e2e suite, or the critical journeys if the suite is large (agree on scope and log it).
3. Add the new e2e target to the gate, run it on the current version until it is green, then continue.

## Karma

- Default unit test builder for CLI projects for many majors. Run in CI with `--watch=false --browsers=ChromeHeadless` (the gate does).
- v13: TestBed teardown default changes (`migration-v13-testbed-teardown`).
- v15: `update-karma-main-file`.
- v20/v21: `remove-default-karma-config` removes Karma config files that match the defaults.
- v22: `istanbul-lib-instrument` becomes an optional peer; `add-istanbul-instrumenter` adds it when Karma is used. Optional `migrate-karma-to-vitest` exists; it needs approval and its own step.

## Jest

- `jest-preset-angular` (or `@nx/jest` in Nx) accepts a range of Angular majors, and its own major does not follow Angular's: 14.6 takes 15 to 20, 15 takes 18 to 20, 16.2 takes 19 to 22, 17 takes 20 to 22. `deps-check.mjs` picks a version that accepts both sides of the hop, so update it before core. Newer majors need a newer Jest.
- `Cannot find module '@angular/core/testing'`: set `isolatedModules: true` in the spec tsconfig.
- Locale files are `.mjs` from v13 and `.js` from v20: adjust `moduleNameMapper` or `transformIgnorePatterns`.
- The experimental `@angular-devkit/build-angular:jest` builder is removed in v22 (guide item); projects on it move to `jest-preset-angular` or to the unit-test builder with approval.

## Vitest

- The `@angular/build:unit-test` builder runs Vitest. New projects in recent majors use it; existing ones move only through the optional v22 migration or by hand with approval.
- After moving: same test count, same coverage thresholds, CI command updated.
- Known failures (`diagnose.mjs --search vitest`): NG0908 (add `zone.js` and `zone.js/testing` to the test polyfills), `ProxyZone` (add `zone.js/plugins/vitest-patch` to keep `fakeAsync`), NG8001/NG8004 for components declared in an NgModule (add the module files to the spec tsconfig), and "Top-level await is not available" in zoneless projects (remove `polyfills`).

## Timing changes across hops

Hop files list them. Typical ones: extra change detection rounds in tests (v18), `whenStable` semantics (v18), effects timing and `fakeAsync` flushing timers (v19), animations flushed with change detection (v20), TestBed rethrowing errors and router navigations needing more microtasks (v21), `stream` resolving synchronously (v22). Fix tests to wait for stability; do not add sleeps.

`RouterTestingModule` is deprecated: `provideRouter` with `RouterTestingHarness` is the replacement (modernization, not required in a hop).

## Sources

- https://angular.dev/guide/testing
- https://angular.dev/guide/testing/migrating-to-vitest
- https://github.com/angular/angular-cli/blob/main/CHANGELOG.md
- https://github.com/angular/protractor
