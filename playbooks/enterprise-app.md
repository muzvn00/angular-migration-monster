# Playbook: enterprise app

For large applications: several projects, many third-party packages, CI, SSR, NgRx, internal libraries (`suggestedPlaybook: enterprise-app`).

## Before Phase 3

1. **Inventory**: run `deps-check.mjs` and list every package that blocks a hop. Agree with the user on each blocker before starting (wait, replace, remove, fork).
2. **Owners**: ask who owns CI, deployment and each internal library. Changes outside the repository need their approval.
3. **Test strength**: record unit test count, e2e coverage of main journeys and visual tests in the baseline summary. Weak e2e means a manual check list for each landmark hop.
4. **Release plan**: ask whether each hop is merged and released on its own (safer, slower) or the whole branch at once. Record the choice.
5. **Freeze window**: long migrations conflict with feature work. Suggest rebasing the migration branch on the main branch after each green hop, and re-running the gate after each rebase.

## Adjustments to the plan

- Stop before each landmark hop (v8→v9, v12→v13, v14→v15, v15→v16, v16→v17, v18→v19, v20→v21, v21→v22) and show its manual items.
- Cross-hop work as separate, gated steps: TSLint → ESLint (v12+), Material MDC (v15/16), Protractor replacement (before v19), Universal → `@angular/ssr` (v17).
- SSR: set `ssr.host` in `gate.config.json` to a production host name from the start.
- CI: Node version changes per hop go into CI in the same hop, with the CI owner's approval.
- Big codebases: when a manual item touches hundreds of files, show the user the count and a split (by folder or library), one commit per part.

## Gate configuration

Use `gate.config.json` to:

- Add every project and test command the CI runs (the gate should be at least as strict as CI).
- Record approved skips (for example e2e that needs a backend) with a reason and who approved.
- Tune `bundleGrowthFailPercent` only with the user's agreement.

## Report

The report must list remaining deprecations per library and the manual checks per team.
