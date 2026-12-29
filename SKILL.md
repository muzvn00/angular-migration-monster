---
name: angular-migration-monster
description: Upgrades and migrates Angular projects safely, one major version at a time, from AngularJS 1.x or any Angular 2+ version to any newer version. Detects the workspace (Angular CLI, Nx, libraries, micro-frontends, SSR, Material, NgRx), plans every hop, runs ng update or nx migrate with the official schematics, gates each hop on build, tests, lint and SSR checks against a recorded baseline, and keeps resumable state in .migration/. Use when the user wants to upgrade, update or migrate Angular, run "ng update", jump versions (for example "Angular 12 to 22"), move AngularJS to Angular, upgrade an Nx Angular workspace or Angular Material, or apply the official standalone, signals, control flow, inject() or zoneless migrations to an existing app. Not for writing new Angular features or components; use the angular-developer skill for that.
license: MIT
compatibility: Works in any agent that supports Agent Skills and can run shell commands. Needs git, Node.js 16 or newer, access to the npm registry, and write access to the project including its .git folder.
---

# Angular Migration Monster

Moves an existing Angular codebase from its current version to a target version, then (only if asked) modernizes it. Every step is small, verified and reversible.

`<skill>` below means the folder this file is in. Run scripts from the project root: `node <skill>/scripts/detect.mjs`. They need only Node 16+ (no npm packages) and work on Windows, macOS and Linux.

## Start here, every time

1. If `.migration/state.json` exists in the project, read it and the last 40 lines of `.migration/MIGRATION_LOG.md`, then continue at the phase and hop it records. Do not start over: the state file is how work survives a full context window or a new session.
2. Otherwise start at Phase 0.
3. Tell the user in one line where you are: "Resuming hop v17→v18, step 5 (manual items)" or "Starting a new migration".

## Golden rules

1. **Upgrade first, modernize later.** Reach the target version with the smallest code change. Standalone, signals, control flow and zoneless come afterwards and only when the user asks. Mixing them makes a failing hop impossible to diagnose.
2. **One major per hop.** Never skip a major and never combine two. The official update guide says `ng update` cannot update an app more than one major at a time. There is no Angular 3: v2 goes to v4.
3. **Official tools first.** `ng update` (or `nx migrate` in Nx workspaces), then each package's own schematics. Edit by hand only what schematics do not cover. Bulk regex or codemods only after showing the user a reviewed diff.
4. **Baseline before any change.** Failures that already exist are logged as pre-existing, not silently fixed.
5. **A hop is done only when its gate passes and its checklist is 100% resolved**: every item done, or n/a with a reason (`coverage.mjs`). Coverage proves the procedure was followed, not that the app is correct; the gate and a human review do that.
6. **No shortcuts to green** without the user's explicit approval: no `--force`, no `--legacy-peer-deps`, no skipped or deleted tests, no new `any`, no `@ts-ignore` or `eslint-disable`, no weakened lint or compiler options, no deleted lockfile. Log every approved exception in `MIGRATION_LOG.md`.
7. **All state lives in `.migration/`** (state.json, profile.json, baseline.json, MIGRATION_PLAN.md, MIGRATION_LOG.md, checklists/, gates/). Update it after every step.
8. **Dedicated branch, one commit per step, a tag per green hop** (`migration/v17-green`), so any hop can be rolled back.
9. **Stop and ask** on: a dirty tree; a package with no version compatible with the next hop; a gate still failing after 3 fix attempts on the same failure; any change to a library's public API; any risk of behavior change (SSR falling back to client rendering, change-detection timing, router behavior, default changes such as OnPush or strict templates in v22).
10. **Never trust memory for version facts.** Read `<skill>/references/hops/v<N>-to-v<N+1>.md` and `<skill>/data/*.json`. When the Angular CLI MCP server is available, confirm details with its `search_documentation` tool. Items marked `UNVERIFIED:` in this skill are never applied without checking them first.

## In any agent

- **Permissions.** Installs need the network, and commits, branches and tags write to `.git`. Some agents block both by default (the Codex sandbox does). Ask the user for that access in Phase 0. A blocked command is not a migration failure, and never a reason to skip a commit, a tag or a check.
- **Long commands.** Installs, `baseline.mjs` and `verify.mjs` can run for many minutes. Use the longest timeout your agent allows, or run them in the background and wait for the exit code. A run that was cut off is neither a pass nor a failure: run it again.
- **Questions.** Where this skill says to stop and ask, ask in the chat and end the turn. If nobody can answer (CI, a cloud agent), stop after the plan and report it.
- **No shell.** Without a way to run commands, only explain the steps. Never fill in results.

## Workflow

Copy this checklist into your reply and keep it current:

```
Migration progress:
- [ ] Phase 0 Preflight (clean tree, branch, tools)
- [ ] Phase 1 Detect + baseline
- [ ] Phase 2 Plan  ← stop for the user's approval
- [ ] Phase 3 Execute: hop vA→vB ... (one line per hop)
- [ ] Phase 4 Modernize (only if asked)
- [ ] Phase 5 Report
```

### Phase 0: Preflight

Follow `<skill>/checklists/preflight.md`. In short: the project is a git repo; `git status --porcelain` is empty (if not, stop and ask the user to commit or stash; never use `--allow-dirty`); create or check out `migration/angular-v<from>-to-v<to>`; detect the package manager from the lockfile and use it everywhere; dependencies install without errors. Add `.migration/` to version control unless the user prefers otherwise; it is the audit trail.

### Phase 1: Detect and baseline

1. Run `node <skill>/scripts/detect.mjs`. It writes `.migration/profile.json`: versions, AngularJS presence, workspace type, builders per project, SSR, Material (including legacy imports), NgRx, federation, i18n, lint setup, NgModule vs standalone ratio, zone-dependent code, patches, registries, CI files, size and a risk score with reasons. See `<skill>/references/detection.md` to interpret it.
2. If the current Node is outside the range of the current Angular version, propose a switch first (ask before installing anything). Old projects can keep a modern Node for the scripts and pass `--project-node <dir>` to `baseline.mjs` and `verify.mjs`.
3. Run `node <skill>/scripts/baseline.mjs`. It runs install, type-check, production build of every project, unit tests, lint, e2e and SSR render if present, and records results, test counts and bundle sizes in `.migration/baseline.json`. Anything already failing is recorded as pre-existing. Commands can be overridden in `.migration/gate.config.json` (`<skill>/references/verification-gates.md`).
4. Summarize the profile and baseline for the user in a few lines.

### Phase 2: Plan (stop for approval)

1. Ask for the target version if the user did not give one. Default: the latest stable major in `<skill>/data/versions.json`.
2. Run `node <skill>/scripts/plan.mjs --to <major>`, then `node <skill>/scripts/deps-check.mjs --to <major>`, then `plan.mjs --to <major> --force-replan` to fold the dependency results in. The plan (`.migration/MIGRATION_PLAN.md`) lists hops, Node and TypeScript per hop, ordered commands, expected automatic migrations, checklist sizes, third-party packages that must move in step, and risks.
3. Read the playbook named by `profile.suggestedPlaybook` and apply its extra steps to the plan (see "Where to look"). Read `<skill>/references/planning.md` for ordering rules and how often to stop.
4. Show the plan. **Stop and wait for approval.** Record the approval and any changes in `MIGRATION_LOG.md`, and set `"planApproved": true` and `"phase": "plan-approved"` in `state.json`.

### Phase 3: Execute, one hop at a time

For each hop, read `<skill>/references/hops/v<N>-to-v<N+1>.md` and follow `<skill>/checklists/per-hop.md`. Details and edge cases: `<skill>/references/execution.md`.

1. Read state; require a clean tree; stay on the migration branch. Run `node <skill>/scripts/diagnose.mjs --scan --hop <N>`: it lists failures other projects reported on this hop that match this project. Handle or rule out each one first.
2. If the hop needs another Node or TypeScript version, propose the switch (nvm, fnm, volta). Ask before installing anything.
3. Run the hop's update commands from the hop file, through the project's package manager. Typical form from v9 on: `npx ng update @angular/core@<N> @angular/cli@<N> --create-commits`. In Nx: `npx nx migrate <version>`, review `package.json` and `migrations.json`, install, then `npx nx migrate --run-migrations --create-commits`. Optional migrations run only with approval, one per step.
4. Update ecosystem packages exactly where the plan puts them: some before the hop, some in the same command as core or Material (angular-eslint, builders and UI kits with a strict peer on the CLI or CDK, or `ng update` stops), the rest after (NgRx and others).
5. Apply the hop's manual items. Each item in the hop file has a search hint; use it to find affected code.
6. Commit, then run the gate: `node <skill>/scripts/verify.mjs --hop <N>`. It fails on uncommitted changes; `--only` is for fixing and never makes a hop green. See `<skill>/references/verification-gates.md`.
7. On failure, run `node <skill>/scripts/diagnose.mjs` (or `--log <file>` for the output of a failed update or install) before guessing: it matches the logs with known failures, their cause and their fix. A match is a lead to confirm, not proof. Fix and re-run, at most 3 attempts per distinct failure. Log every attempt and decision. Then stop and ask. `<skill>/references/troubleshooting.md` covers peer dependency conflicts, builder errors, TypeScript errors and fix loops.
8. Run `node <skill>/scripts/coverage.mjs --hop <N>` and resolve every open item (done with a note, or n/a with a checkable reason).
9. Commit, tag `migration/v<N>-green`, set the hop's status to `green` in `state.json`, tell the user the hop is green, and continue to the next hop. Rollback steps are in `<skill>/references/git-and-rollback.md`.

### Phase 4: Modernize (opt-in)

Only when the user asks and the target version is green. Offer the official schematics in this order, one schematic per commit, gate after each: standalone (three modes), control flow, inject(), signal inputs, outputs, signal queries, lazy routes, cleanup migrations, then OnPush and zoneless. List what the installed version offers with `npx ng generate @angular/core: --help` before suggesting anything. Run `diagnose.mjs --scan --modernize` first: it finds templates and modules these schematics are known to break. Details per topic are in `<skill>/references/modernization/`. For how new code should look afterwards, point to the `angular-developer` skill instead of writing style guidance here.

### Phase 5: Report

Run `node <skill>/scripts/report.mjs`. It writes `MIGRATION_REPORT.md` from `<skill>/templates/MIGRATION_REPORT.md`: versions before and after, hops, commits and tags, automatic vs manual changes, approved exceptions, pre-existing failures, remaining items, what a human must check (runtime behavior, SSR, performance), next steps. Then follow `<skill>/checklists/final-acceptance.md`. Do not push, open a PR or publish a package unless the user asks.

## Where to look

**Playbooks** (pick one in Phase 2; they adjust the plan, not the rules):
- Single app, few dependencies → `<skill>/playbooks/small-app.md`
- Large app, many third-party libraries, CI, SSR → `<skill>/playbooks/enterprise-app.md`
- Nx workspace → `<skill>/playbooks/nx-monorepo.md`
- Publishable libraries (ng-packagr, peer ranges) → `<skill>/playbooks/library-author.md`
- Module Federation or Native Federation host and remotes → `<skill>/playbooks/micro-frontends.md`
- AngularJS 1.x present → `<skill>/playbooks/angularjs-to-angular.md`

**Core references:**
- Reading `profile.json`, risk score → `<skill>/references/detection.md`
- Hop list, ordering, risk, large-project strategies → `<skill>/references/planning.md`
- `ng update` / `nx migrate` details, optional migrations, `--name` / `--migrate-only` → `<skill>/references/execution.md`
- What each gate checks, `gate.config.json`, coverage → `<skill>/references/verification-gates.md`
- Branches, commits, tags, rollback, resuming → `<skill>/references/git-and-rollback.md`
- Errors and fix loops → `<skill>/references/troubleshooting.md`; known failures with cause and fix → `diagnose.mjs --search "<text>"` (data in `<skill>/data/known-issues.json`; do not read the file whole)
- Per-hop facts → `<skill>/references/hops/v<N>-to-v<N+1>.md` (`v2-to-v4.md`, then `v4-to-v5.md` … `v21-to-v22.md`)

**Ecosystem** (read the ones `profile.json` flags):
- Material, CDK, MDC and legacy components → `<skill>/references/ecosystem/material-cdk.md`
- NgRx → `<skill>/references/ecosystem/ngrx.md`
- RxJS → `<skill>/references/ecosystem/rxjs.md`
- Universal to `@angular/ssr`, host validation → `<skill>/references/ecosystem/ssr.md`
- Builders, esbuild, custom webpack → `<skill>/references/ecosystem/build-system.md`
- Protractor, Karma, Jest, Vitest → `<skill>/references/ecosystem/testing.md`
- TSLint to angular-eslint → `<skill>/references/ecosystem/linting.md`
- Nx specifics → `<skill>/references/ecosystem/nx-monorepo.md`
- Federation and shared singletons → `<skill>/references/ecosystem/micro-frontends.md`
- i18n → `<skill>/references/ecosystem/i18n.md`
- Other libraries, abandoned packages, replacements → `<skill>/references/ecosystem/third-party-libs.md`
- Node, TypeScript, zone.js → `<skill>/references/ecosystem/node-typescript-zone.md`

**Modernization** (Phase 4 only): `<skill>/references/modernization/` → `standalone.md`, `control-flow.md`, `signal-inputs-outputs-queries.md`, `inject.md`, `lazy-routes.md`, `zoneless-onpush.md`, `template-cleanup.md`.

**AngularJS:** `<skill>/references/legacy/angularjs-hybrid.md` (strategy choice, ngUpgrade, sequencing, cut-over).

**Checklists:** `<skill>/checklists/preflight.md`, `<skill>/checklists/per-hop.md`, `<skill>/checklists/final-acceptance.md`.

## Scripts

| Script | Does | Writes |
|---|---|---|
| `detect.mjs` | Profiles the workspace (read-only) | `.migration/profile.json` |
| `baseline.mjs` | Runs every check before changes | `.migration/baseline.json` |
| `plan.mjs --to N` | Builds the hop plan from `data/` | `.migration/MIGRATION_PLAN.md`, `checklists/`, `state.json` |
| `deps-check.mjs --to N` | Compares each dependency's peer ranges with each hop (`npm view`) and says where in the hop it moves | `.migration/deps-check.json` |
| `diagnose.mjs` | Matches failed logs, or the project before a hop (`--scan`), with known upgrade failures | nothing |
| `verify.mjs --hop N` | Runs the gate, compares with the baseline, scans the diff | `.migration/gates/hop-N.json` |
| `coverage.mjs --hop N` | Shows and updates the hop checklist (`--list`, `--set`) | `.migration/checklists/hop-N.json` |
| `report.mjs` | Final report | `MIGRATION_REPORT.md` |
| `refresh-data.mjs` | Maintainers only: rebuilds `data/` and hop file data blocks from official sources | `<skill>/data/*.json` |
| `selftest.mjs` | Maintainers only: offline checks of the scripts and data | nothing |

Every script prints a short summary and exits non-zero on failure. Add `--help` for options. Read a script only when it fails in a way its message does not explain.

## Angular CLI MCP server (optional)

If tools from the Angular CLI MCP server (`npx -y @angular/cli mcp`) are available, use them; never require them:
- `list_projects` to confirm projects and builders found by `detect.mjs`.
- `run_target` for build, test and lint targets while fixing a failure (the final gate still runs `verify.mjs`).
- `search_documentation` to confirm a version fact or an API before a manual change.
- `onpush_zoneless_migration` in Phase 4 for the OnPush and zoneless steps: apply its one change, run tests, call it again until it reports done.
- `get_best_practices` only in Phase 4, when deciding how modernized code should look.
