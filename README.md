<div align="center">

<img src="assets/logo.svg" alt="Angular Migration Monster logo" width="160">

# Angular Migration Monster

**Stuck on an old Angular? Upgrade it safely, one major at a time.**

An agent skill for AngularJS 1.x and Angular 2+ projects, using official tools, with a check after every step.

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Install](#install) · [What you get](#what-you-get) · [Safety](#safety) · [Limits](#limits)

</div>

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

## What you get

A plan you approve before anything changes. Excerpt from a run on the bundled Angular 15 sample:

```text
# Migration plan: Angular 15 → 22
Status: waiting for approval. Nothing has been changed yet.
- Hops: 7 (v15-to-v16 ... v21-to-v22)
- Risk: 31 (low); playbook: enterprise-app

### v15-to-v16
  1. npx ng update @angular/core@16 @angular/cli@16 --create-commits
  2. npx ng update @angular/material@16 --create-commits
- Checklist: 44 items, 44 to resolve
```

## How it works

1. **Preflight:** clean git tree, its own branch, the right Node version.
2. **Detect:** reads your workspace and scores the risk.
3. **Baseline:** records build, tests and lint before any change.
4. **Plan:** one hop per major, then waits for your approval.
5. **Execute:** runs each hop and tags it when it passes.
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
data/                    versions.json, update-guide.json, hops.json (generated)
scripts/                 detect, baseline, plan, deps-check, verify, coverage, report, refresh-data, selftest
evals/                   evals.json and static fixtures
assets/                  logo files
```

</details>

<details>
<summary><b>Refreshing the data</b></summary>

```
node scripts/refresh-data.mjs            # fetches angular.dev, npm, GitHub, unpkg, nx.dev
node scripts/refresh-data.mjs --offline --cache <dir>   # rebuild from a cache
node scripts/selftest.mjs                # offline checks
```

`refresh-data.mjs` rewrites `data/*.json` and only the `GENERATED` block of each hop file; hand-written sections and `curated` entries in `hops.json` are kept. New majors get a new hop file from `references/hops/_template.md`, which then needs hand-written notes.

Data in this version: Angular 22.3.4 latest; update guide data from angular/angular commit 620630ad (401 steps).

</details>

## Contributing

Issues and pull requests are welcome. Run `node scripts/selftest.mjs` before you open a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
