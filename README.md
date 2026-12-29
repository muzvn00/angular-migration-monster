<div align="center">

<img src="assets/logo.svg" alt="Angular Migration Monster logo" width="160">

# Angular Migration Monster

**Stuck on an old Angular? Upgrade it safely, one major at a time.**

An agent skill for AngularJS 1.x and Angular 2+ projects, using official tools, with a check after every step.

Works with **Claude Code**, **Codex**, **Cursor**, **GitHub Copilot**, **VS Code**, **Gemini CLI**, **OpenCode** and **Devin / Windsurf**.

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Install](#install) · [What you get](#what-you-get) · [Known failures](#known-failures) · [Tested on](#tested-on-real-projects) · [Safety](#safety) · [Limits](#limits)

</div>

## Install

It works in any agent that supports [Agent Skills](https://agentskills.io). With the `skills` CLI (Node 22.20+), which asks which agents you use:

```
npx skills add muzvn00/angular-migration-monster -g
```

Or clone it into your agent's personal skills folder:

| Agent | Folder |
|---|---|
| Claude Code | `~/.claude/skills/` |
| Codex, Cursor, GitHub Copilot, VS Code, Gemini CLI, OpenCode, Devin / Windsurf | `~/.agents/skills/` |

```
git clone https://github.com/muzvn00/angular-migration-monster ~/.claude/skills/angular-migration-monster
git clone https://github.com/muzvn00/angular-migration-monster ~/.agents/skills/angular-migration-monster
```

Prefer the personal folder over the project's own: the skill ships small sample apps that Nx and Jest pick up as yours inside a repository.

The agent needs network access and write access to `.git`. Codex blocks both by default and asks you first.

Then ask, for example: "Upgrade this project from Angular 15 to 22" or "We're on AngularJS 1.8 with a hybrid app on Angular 8, plan the migration".

## What you get

A plan you approve before anything changes. Excerpt from a run on the bundled Angular 15 Material sample:

```text
# Migration plan: Angular 15 → 22
Status: waiting for approval. Nothing has been changed yet.
- Hops: 7 (v15-to-v16 ... v21-to-v22)
- Risk: 51 (medium); playbook: enterprise-app

### v15-to-v16
  1. npx ng update @angular/core@16 @angular/cli@16 @angular-eslint/builder@16 --create-commits
  2. npx ng update @angular/material@16 --create-commits
  3. npx ng update @ngrx/store@16 --create-commits
- Checklist: 45 items, 45 to resolve
- Known problems this project may meet:
  - mdc-migration touches components that were not selected: src/app/app.module.ts:3
```

## Known failures

The skill carries 105 upgrade failures, most of them reported by real projects, each with its cause, fix, hops and source link. They cover the hops from v8 to v22 best; for older hops it relies on the official guide data. It uses them in two ways:

- **Before a hop** it scans your project for the conditions that lead to them.
- **After a failure** it matches the log and names the cause.

```
node scripts/diagnose.mjs --scan --hop 22      # run from your project, with the path to this skill
node scripts/diagnose.mjs --log update.log
```

```text
[peer-conflict] ng update stops on incompatible peer dependencies (v6+)
  cause: ng update checks the peer range of every installed package against the new versions. [...]
  fix: Read the package name in the message and put its matching version in the same command [...]
  matched: Package "@angular-eslint/schematics" has an incompatible peer dependency to "@angular/cli" [...]
```

## Tested on real projects

The skill upgraded these public projects in Linux containers, one major at a time. A hop counts only when its gate finds no new failure in install, type checks, build, tests and lint against the state before the upgrade.

| Project | What it is | Hops passed | Tests |
|---|---|---|---|
| [angular-spotify](https://github.com/trungvose/angular-spotify) | Nx, 87 projects, Yarn 1, NgRx, ng-zorro, Jest | v17 to v22 | 121 of 121 |
| [angular-ngrx-material-starter](https://github.com/tomastrajan/angular-ngrx-material-starter) | CLI app from 2021, npm, Material, NgRx, Karma | v12 to v22 | 148 of 148 |
| [ThingsBoard UI](https://github.com/thingsboard/thingsboard) | very large app, custom webpack, patched packages | v15 to v16 | none counted, see below |

None of them passed by commands alone. Libraries had to be replaced or updated, code and specs corrected, and some decisions belong to a project's owner.

<details>
<summary><b>What was decided or left open in these trials</b></summary>

- **Bundle size grew:** +15.5% in angular-spotify and +37% in the starter, where the largest steps were v15, v16 with the new Material components, and v20. The starter's size budget was raised.
- **Failures from before the upgrade stayed:** 52 of 71 test tasks of angular-spotify already stopped in v17, because they point to a `jest.config.js` that does not exist. Its three spec type checks that fail were accepted in v20: they fail the same way on v19.
- **The starter's look changed:** after the move to the new Material components some cards need their padding and layout corrected. Six screens opened in Chrome without console errors.
- **The starter's Protractor suite** did not run before the upgrade either, and the CLI dropped Protractor in v19. It was not replaced.
- **ThingsBoard** compiles and builds on v16. Its tests, spec type check and lint already failed before the upgrade, so they prove little. Two of its patches for libraries were not carried over.
- Two small generated apps passed as well: v17 to v18, and v21 to v22 with SSR and Vitest.
- DSpace, Bitwarden and Spartacus were used for detection and planning only.

</details>

## How it works

1. **Preflight:** clean git tree, its own branch, the right Node version.
2. **Detect:** reads your workspace and scores the risk.
3. **Baseline:** records build, tests and lint before any change.
4. **Plan:** one hop per major, with every dependency in the command where it has to move, then waits for your approval.
5. **Execute:** runs each hop, looks up known failures, and tags it when it passes.
6. **Modernize (optional):** standalone, control flow, signals, zoneless.
7. **Report:** writes `MIGRATION_REPORT.md`.

It upgrades projects and does not write new features. For how new Angular code should look, use the official `angular-developer` skill.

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

## Limits

- Gates prove install, compile, build, tests, lint, e2e and SSR render. They do not prove runtime behavior the tests do not cover.
- Third-party compatibility comes from declared peer ranges; open-ended ranges are flagged, not proven.
- Known failures come from public issues and docs. Entries that only users reported are marked, and a match is a lead, not proof. Their fixes were not all reproduced here.
- The trials above cover v12 to v22, on Linux containers. Hops below v12, AngularJS, micro-frontends, pnpm and real e2e suites were tested on sample files only.
- AngularJS conversion is guided piece by piece; the skill does not rewrite AngularJS code in bulk.
- Windows, macOS and Linux are supported by the scripts; project scripts written for one shell may need WSL or Docker.

## For maintainers

<details>
<summary><b>Project layout</b></summary>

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
data/                    versions.json, update-guide.json, hops.json (generated), known-issues.json (hand-written)
scripts/                 detect, baseline, plan, deps-check, diagnose, verify, coverage, report, refresh-data, selftest
evals/                   evals.json and static fixtures
assets/                  logo files
agents/                  name and icon for the ChatGPT and Codex app
```

</details>

<details>
<summary><b>Refreshing the data</b></summary>

```
node scripts/refresh-data.mjs            # fetches angular.dev, npm, GitHub, unpkg, nx.dev
node scripts/refresh-data.mjs --offline --cache <dir>   # rebuild from a cache
node scripts/selftest.mjs                # offline checks
```

`refresh-data.mjs` rewrites the three generated files in `data/` and only the `GENERATED` block of each hop file; hand-written sections and `curated` entries in `hops.json` are kept. New majors get a new hop file from `references/hops/_template.md`, which then needs hand-written notes.

Data in this version: Angular 22.3.4 latest; update guide data from angular/angular commit 620630ad (401 steps).

</details>

## Contributing

Issues and pull requests are welcome. Run `node scripts/selftest.mjs` before you open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
