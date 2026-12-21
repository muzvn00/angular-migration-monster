# angular-migration-monster

An Agent Skill that upgrades Angular projects safely: from AngularJS 1.x or any Angular 2+ version to any newer version, one major at a time, with official tools, recorded baselines, a verification gate per hop and resumable state.

It does not write new features. For how new Angular code should look, use the official `angular-developer` skill.

## What it does

1. **Preflight**: clean git tree, migration branch, package manager, Node version.
2. **Detect**: profiles the workspace (`.migration/profile.json`): versions, AngularJS, Angular CLI or Nx, builders, SSR, Material, NgRx, federation, i18n, lint and test tools, code metrics, risk score.
3. **Baseline**: runs install, type-check, build, tests, lint, e2e and an SSR render before any change.
4. **Plan**: one hop per major (there is no Angular 3), Node/TypeScript per hop, ordered commands, automatic migrations, checklist from the official update guide data, third-party blockers. Stops for approval.
5. **Execute**: `ng update` / `nx migrate` with `--create-commits`, ecosystem packages in order, manual items from the hop file, gate (`verify.mjs`) and checklist coverage (`coverage.mjs`), tag per green hop.
6. **Modernize** (opt-in): official schematics for standalone, control flow, `inject()`, signal inputs/outputs/queries, lazy routes, cleanup, OnPush and zoneless.
7. **Report**: `MIGRATION_REPORT.md`.

## Install

Claude Code, personal skill:

```
git clone https://github.com/muzvn00/angular-migration-monster ~/.claude/skills/angular-migration-monster
```

or copy this folder to `~/.claude/skills/angular-migration-monster/` (project-level: `.claude/skills/angular-migration-monster/` in the repository).

With the `skills` CLI:

```
npx skills add muzvn00/angular-migration-monster
```

Then ask, for example: "Upgrade this project from Angular 15 to 22" or "We're on AngularJS 1.8 with a hybrid app on Angular 8, plan the migration".

## Requirements

- Node 16+ for the scripts (18+ for `refresh-data.mjs`). No npm packages.
- git.
- The project's own toolchain (Angular CLI or Nx through the project's package manager).
- Old projects that need an old Node: keep a modern Node for the scripts and pass `--project-node <dir>` to `baseline.mjs` and `verify.mjs`.

## Safety

- Works only on a clean tree, on its own branch, one commit per step, a tag per green hop.
- Never uses `--force`, `--legacy-peer-deps`, skipped tests, new `any`, `@ts-ignore` or relaxed compiler options without the user's approval; the gate scans the diff for them.
- Stops and asks on blockers, repeated failures, public API changes and behavior changes.
- Never pushes, opens pull requests or publishes packages unless asked.
- Version facts come from `data/` (generated from official sources) and the hop files, not from model memory. Items the build could not verify are marked `UNVERIFIED:` and are not applied automatically.

## Layout

```
SKILL.md                 workflow, golden rules, where to look
references/              detection, planning, execution, gates, git, troubleshooting
references/hops/         one file per hop (v2-to-v4 ... v21-to-v22), generated data + hand-written notes
references/ecosystem/    Material, NgRx, RxJS, SSR, builders, testing, lint, Nx, federation, i18n, ...
references/modernization/ standalone, control flow, signals, inject, lazy routes, zoneless, cleanup
references/legacy/       AngularJS hybrid
playbooks/               small app, enterprise app, Nx, library author, micro-frontends, AngularJS
checklists/              preflight, per hop, final acceptance
templates/               plan, log, report
data/                    versions.json, update-guide.json, hops.json (generated)
scripts/                 detect, baseline, plan, deps-check, verify, coverage, report, refresh-data, selftest
evals/                   evals.json and static fixtures
```

## Refreshing the data (maintainers)

```
node scripts/refresh-data.mjs            # fetches angular.dev, npm, GitHub, unpkg, nx.dev
node scripts/refresh-data.mjs --offline --cache <dir>   # rebuild from a cache
node scripts/selftest.mjs                # offline checks
```

`refresh-data.mjs` rewrites `data/*.json` and only the `GENERATED` block of each hop file; hand-written sections and `curated` entries in `hops.json` are kept. New majors get a new hop file from `references/hops/_template.md`, which then needs hand-written notes.

Data in this version: Angular 22.3.4 latest; update guide data from angular/angular commit 620630ad (401 steps).

## Limits

- Gates prove install, compile, build, tests, lint, e2e and SSR render. They do not prove runtime behavior the tests do not cover.
- Third-party compatibility comes from declared peer ranges; open-ended ranges are flagged, not proven.
- AngularJS conversion is guided piece by piece; the skill does not rewrite AngularJS code in bulk.
- Windows, macOS and Linux are supported by the scripts; project scripts written for one shell may need WSL or Docker.

