# OnPush and zoneless

Last step of Phase 4. It changes when change detection runs, so bugs appear at runtime, not at compile time. Small steps, user approval for each, and manual testing of the main journeys.

## Contents

- Where the project starts
- No generate schematic
- With the Angular CLI MCP server
- Without the MCP server
- Zoneless
- Sources

## Where the project starts

- Before v22: components without `changeDetection` use the default (eager) strategy.
- v22: components without `changeDetection` are OnPush by default. The update's `change-detection-eager` migration adds `ChangeDetectionStrategy.Eager` to every component that had no strategy, so behavior did not change. Removing those `Eager` lines one component (or folder) at a time is the OnPush migration on v22+.
- v21: zone-based apps got `provideZoneChangeDetection()` explicitly.

## No generate schematic

There is no `@angular/core` generate schematic for OnPush or zoneless in the 22.3.4 collection. Do not invent one.

## With the Angular CLI MCP server

If the `onpush_zoneless_migration` tool is available (Angular CLI MCP server, `npx -y @angular/cli mcp`): call it, apply the one change it proposes, run the tests (or the gate), commit, call it again. Repeat until it reports that the migration is complete. Log each step.

## Without the MCP server

Per component, leaf components first:

1. Make sure state that the template reads changes in a way OnPush sees: signals, `async` pipe, new object references for inputs, or explicit `markForCheck()`.
2. Set `changeDetection: ChangeDetectionStrategy.OnPush` (or remove `Eager` on v22+).
3. Run the component's tests and open the screen.
4. Commit. Next component.

Patterns that break under OnPush: mutating arrays/objects passed as inputs, values set in `setTimeout`/third-party callbacks without signals or `markForCheck`, template getters reading mutable service state.

## Zoneless

After OnPush is done everywhere (or the user accepts the risk):

1. Replace `provideZoneChangeDetection()` with `provideZonelessChangeDetection()` (name since v20; before v20 `provideExperimentalZonelessChangeDetection`).
2. Remove `zone.js` from `polyfills` in `angular.json` (build and test) and from `package.json` when nothing else uses it.
3. Tests: `fakeAsync`/`tick` need zone.js; tests using them must move to `await fixture.whenStable()` or keep `zone.js/testing` in the test polyfills (user's choice).
4. `NgZone.onStable`, `NgZone.run` and `runOutsideAngular` calls: review each (detect.mjs `zoneDependent` count gives the scale).
5. Third-party libraries that rely on zone.js to trigger change detection need signals or `markForCheck` around their callbacks.

UNVERIFIED: the exact minor where zoneless became stable. Check the installed version's API docs (`search_documentation` in the MCP server) before calling it stable to the user.

## Sources

- https://angular.dev/guide/zoneless
- https://angular.dev/best-practices/skipping-subtrees
- https://angular.dev/ai/mcp
- https://angular.dev/update-guide?v=21.0-22.0&l=3
