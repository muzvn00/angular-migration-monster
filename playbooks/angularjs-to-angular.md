# Playbook: AngularJS to Angular

For projects with AngularJS 1.x code (`angularjs` found in `profile.json`; `suggestedPlaybook: angularjs-to-angular`). Read `references/legacy/angularjs-hybrid.md` first.

## Phase 2 additions

1. Present the three strategies (hybrid incremental, vertical slices, rewrite) with the profile numbers, and let the user choose. Record it.
2. If an Angular side exists (hybrid already in place), plan its hops as usual. Conversions of AngularJS pieces pause during hops.
3. If there is no Angular side yet, the first milestone is the hybrid bootstrap on the latest Angular major the user accepts (a new Angular app around the AngularJS code). There are no hops to run in that case: `plan.mjs` writes a plan with no hops and the AngularJS strategy rule. After the hybrid bootstrap is green, run `detect.mjs` and `plan.mjs` again for later Angular majors.
4. E2E tests are the main safety net. If there are none, agree with the user on a minimal e2e suite of the main journeys before any change.

## Phase 3 additions

- Items flagged `[ngUpgrade]` in each hop checklist apply.
- v21: `UpgradeAdapter` is removed; the hybrid must use `@angular/upgrade/static`.
- v22: `getAngularLib`/`setAngularLib` → `getAngularJSGlobal`/`setAngularJSGlobal`.

## Converting pieces (only when the user asks)

Bottom-up: services, then leaf components, then containers, routing last. One piece per commit, gate after each, with the bridge APIs (`downgradeInjectable`, `downgradeComponent`, `UpgradeComponent`). Track progress in the log: number of `angular.module(` calls left (`detect.mjs`).

## Cut-over

When no AngularJS code remains, remove AngularJS, `@angular/upgrade` and the hybrid bootstrap (own step, own gate, tag `migration/angularjs-removed`).
