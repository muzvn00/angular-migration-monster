# Playbook: small app

For a single application with few dependencies, no SSR, no published libraries, no federation (`suggestedPlaybook: small-app`).

## Adjustments to the plan

- Stop for the user at plan approval, golden-rule stops and the end. Report each green hop in one line.
- Hops can run back to back in one session; still one commit per step and a tag per hop.
- If the project has no tests, say so before Phase 3: the gate then proves only install, type-check and build. Offer to add a smoke test of the main route (a separate commit, before the baseline, with approval).
- Prefer the official update commands only. Few third-party packages means `deps-check.json` is short: read each changelog.

## Typical risks

- Old Node on the user's machine: propose the switch early.
- Material visual changes (v15, v17): list screens for a human check.
- Template strictness (v9 Ivy, v21 host bindings, v22 `strictTemplates` default kept off by the migration).

## After the target

Offer Phase 4 in this order: standalone, control flow (already done by the v21 update if the target is 21+), inject, signal inputs/outputs/queries, lazy routes, cleanup, OnPush/zoneless.
