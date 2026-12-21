# Planning

How `plan.mjs` builds the plan, the ordering rules it applies, and how to adjust it for large projects. The plan is a proposal: show it, wait for approval, and record the approval in the log.

## Contents

- Commands
- Hop list
- Cross-hop rules
- Order inside a hop
- Node and TypeScript switches
- Large projects
- How often to stop
- Changing an approved plan
- Sources

## Commands

```
node <skill>/scripts/plan.mjs --to <major> [--force-replan]
node <skill>/scripts/deps-check.mjs --to <major>
node <skill>/scripts/plan.mjs --to <major> --force-replan   # again, to include deps-check results
```

`plan.mjs` needs `profile.json`. It refuses to replace an approved plan unless `--force-replan` is passed; ask the user before doing that. It writes `.migration/MIGRATION_PLAN.md`, one `.migration/checklists/hop-N.json` per hop and the `hops` list in `state.json`.

## Hop list

One hop per major: v2→v4 (there is no v3), then v4→v5 and so on up to the target. A start on a minor (for example 15.1) is first aligned to the latest patch of its major only when the hop file says so (v8→v9 does). Never combine two majors: the official update guide says `ng update` cannot update an application by more than one major at a time.

## Cross-hop rules

`plan.mjs` adds these rules at the hop where they apply. Each is a step with its own commit and gate.

| Rule | Where |
|---|---|
| AngularJS present: choose a strategy first | Before any hop |
| Mixed `@angular/*` majors: align on the current major | Before hop 1 |
| TSLint → angular-eslint (`convert-tslint-to-eslint`) | On v12 or later, before continuing |
| Every dependency ships Ivy partial code | Before the hop to v16 (ngcc removed in 16.0.0) |
| Material MDC migration complete, no `legacy-*` imports | On v15 or v16, before the hop to v17 |
| `@nguniversal/*` → `@angular/ssr` | Hop v16→v17 (CLI migrations) |
| Protractor replaced | Before the hop to v19 |
| RxJS 6 → 7 (optional) | Any hop from v12.2, after it is green |
| `application` builder (optional) | After reaching the target |
| flex-layout replacement | Before its peer range stops matching |
| Nx: `nx migrate` instead of `ng update` | Every hop |
| Libraries before apps | Every hop |
| Federation: whole fleet moves together | Before hop 1 and every hop |

## Order inside a hop

1. Node/TypeScript switch if needed (approval).
2. `ng update @angular/core@N @angular/cli@N --create-commits` (or `nx migrate`).
3. `ng update @angular/material@N` (CDK comes with it).
4. NgRx (`ng update @ngrx/store@N` once that major is published), angular-eslint, other packages with schematics.
5. Remaining third-party packages from `deps-check.json`, smallest change first.
6. Manual items from the hop file, then the gate, then coverage.

Reason: core migrations assume the old versions of the other packages. Updating them first breaks the migrations' assumptions.

## Node and TypeScript switches

Each hop lists Node and TypeScript ranges from `data/versions.json`. When the running Node is outside the range, propose a switch with the tool the user already has (`nvm`, `fnm`, `volta`, a `.nvmrc`). Ask before installing a Node version. For very old projects (Node 8–12), scripts of this skill need Node 16+: keep a modern Node for the skill and pass `--project-node <dir>` (or `AMM_PROJECT_NODE`) to `baseline.mjs` and `verify.mjs`, so the project's commands run with the old Node. TypeScript comes with `ng update`; never install `typescript@latest`.

## Large projects

- **Workspace with libraries and apps:** libraries first, then apps, inside the same hop. Consumers must build against the new library output.
- **Many apps in one workspace:** still one hop for the whole workspace. `ng update` updates the shared `package.json`. Gate each project; use `gate.config.json` `projects` only to save time while fixing, never to skip a project for the final gate.
- **Several repositories (micro-frontends):** see the micro-frontends playbook. The fleet moves hop by hop, host last.
- **Long-running hops:** commit after each step so another session can resume from `state.json`.
- **CI:** the plan includes the CI Node version change for each hop. Ask before editing CI files.

## How often to stop

- Risk **low**: stop at plan approval, at any golden-rule stop, and at the end.
- Risk **medium**: also report after each green hop.
- Risk **high**: also stop before each landmark hop (v8→v9, v12→v13, v14→v15, v15→v16, v16→v17, v18→v19, v20→v21, v21→v22) and show its manual items.

## Changing an approved plan

Record the change and the reason in `MIGRATION_LOG.md`, ask the user if it changes scope (target, optional migrations, exceptions), then run `plan.mjs --force-replan`. Statuses of finished hops and checklist items are kept.

## Sources

- https://angular.dev/update-guide
- https://angular.dev/reference/versions
- https://angular.dev/cli/update
- https://nx.dev/docs/features/automate-updating-dependencies
