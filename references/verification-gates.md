# Verification gates

What `baseline.mjs` records, what `verify.mjs` checks for each hop, how to configure the commands, and how to read a failed gate.

## Contents

- The two scripts
- Checks
- Gate rules
- Diff scan
- SSR smoke check
- Configuration: gate.config.json
- Reading a failed gate
- Coverage gate
- What gates cannot prove
- Sources

## The two scripts

```
node <skill>/scripts/baseline.mjs [--only build,test] [--project-node <dir>] [--force]
node <skill>/scripts/verify.mjs --hop <N> [--base <git-ref>] [--only build,test] [--project-node <dir>]
```

- `baseline.mjs` runs once, on the untouched project, with a clean tree. It writes `.migration/baseline.json` (commit, results, test counts, bundle sizes, pre-existing failures). It refuses to overwrite a baseline without `--force`. Use `--force` only when the user asks (for example after they fixed a pre-existing failure on purpose).
- `verify.mjs` runs the same checks after a hop. It writes `.migration/gates/hop-N.json` and exits 0 (passed) or 1 (failed). Attempts are counted in `state.json`. After the third failed attempt it tells you to stop and ask.
- `--only` limits the checks while you fix a failure. A partial run never makes a hop green: the final gate of a hop runs without `--only`.
- `coverage.mjs` accepts a gate only while the tracked files are still what the gate tested. Any later change needs a new full gate.
- Logs of every command are in `.migration/logs/`.

## Checks

| Check | Command (default) |
|---|---|
| `install` | Frozen install: `npm ci`, `pnpm install --frozen-lockfile`, `yarn install --frozen-lockfile` (or `--immutable` on Yarn 2+), `bun install --frozen-lockfile` |
| `typecheck` | `tsc --noEmit -p <tsconfig>` for every tsconfig used by build and test targets. On Angular 9 to 15 it runs after the build, because ngcc rewrites library types there |
| `build` | `ng run <project>:build:production` (or `nx run ...`) for each project with a build target, plus its `server` target when it has one (Universal, webpack SSR); falls back to `package.json` scripts and to CLI 1.x commands |
| `test` | `ng run <project>:test` with `--watch=false` (Karma also `--browsers=ChromeHeadless`); Jest and Vitest builders run as configured |
| `lint` | `ng run <project>:lint` where a lint target exists |
| `e2e` | `ng run <project>:e2e` where an e2e target exists |
| `ssr` | Starts the server bundle and requests one page (below) |

A check with no command for the project is not run and is not counted as a failure. A check the baseline ran must keep running.

## Gate rules

The gate fails when any of these is true:

1. A check that passed in the baseline fails now. A check that already failed in the baseline may keep the failures it had, and blocks when it adds new ones: the gate compares type errors, lint errors and failing tests by file and code, and any other output by its error lines. When the two logs cannot be compared, the gate blocks until the user accepts the failure in `acceptedFailures`.
2. A check that passed in the baseline did not run now (including SSR with no server bundle found), unless `skip` lists it with a reason the user approved.
3. Fewer tests pass than in the baseline, fewer tests exist, or more are skipped.
4. Total JS+CSS in `dist/` grew more than `bundleGrowthFailPercent` (default 20%).
5. The SSR check got anything other than server-rendered HTML.
6. The diff since the previous green tag (or the baseline commit) adds an unapproved shortcut (below).
7. A fleet repository (micro-frontends) has a different `@angular/core` version than this one.
8. The installed `@angular/core` or `@angular/cli` is not on the hop's major.
9. There are uncommitted changes outside `.migration/` (a note only with `--only`). Commit first, so the tag points at what was tested.
10. A check fails that the baseline does not have, because a migration added its target. Run it on the last green tag before deciding.
11. An installed package does not accept the installed Angular, TypeScript, RxJS or zone.js (`peerDependencies`), and it was not already so in the baseline. Yarn, pnpm and `--force` install such packages without stopping. When the user decides to keep one, list it in `acceptedPeers`.

## Diff scan

`verify.mjs` reads `git diff --unified=0 <base>` (without `.migration/` and lockfiles) and looks at added lines:

| Kind | Finds |
|---|---|
| `focused-or-skipped-test` | `xit`, `xdescribe`, `fit`, `fdescribe`, `xtest`, `.skip(`, `.only(`, `.todo(` |
| `explicit-any` | `: any`, `<any>`, `as any` (TypeScript files, specs excluded) |
| `ts-ignore` | `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error` |
| `eslint-disable` / `tslint-disable` | disable comments |
| `legacy-peer-deps` | `legacy-peer-deps` or `--force` in config files and scripts |
| `deleted-test-file` | a removed `*.spec.*` / `*.test.*` file |

Migration commits by `ng update` are scanned too. If an official migration adds such a line, review it with the user and approve it as an exception.

## SSR smoke check

When the project has SSR, the gate starts the built server (`dist/**/server/server.mjs` or `main.js`, or `ssr.start` from the config) on a free port, sends `GET /` with the configured `Host` header, and reads the HTML:

The check passes only on HTTP 200 with server-rendered markup (`ng-server-context`, or the `ng-version` attribute Angular puts on the root it renders; a loading placeholder in `index.html` has neither). The failure summary tells the cases apart:

| Summary | Meaning |
|---|---|
| HTTP 200 but no Angular-rendered markup | The server fell back to client rendering. From 19.2.21 / 20.3.17 / 21.1.5 this is what a host that fails validation looks like. Check `allowedHosts`. |
| HTTP 400 | From v22, host validation rejects the host. Configure `allowedHosts` (and `trustProxyHeaders` behind a proxy). |
| Server did not answer | The server did not start or did not answer in time. Read `logTail` in the gate file. |

Host validation rejects `localhost` too unless the app lists it. Without `ssr.host`, the check then tries once more with `localhost` allowed (`NG_ALLOWED_HOSTS`, for that test process only) and says so in the summary: rendering works, the production hosts are not tested. When the baseline rendered without this, the gate fails until `ssr.host` names a listed production host.

Set `ssr.host` to the real production host name when you know it, so the check matches production.

## Configuration: gate.config.json

Optional file `.migration/gate.config.json`. Every key is optional:

```json
{
  "checks": ["install", "typecheck", "build", "test", "lint", "e2e", "ssr"],
  "skip": ["e2e"],
  "skipReasons": { "e2e": "Needs the staging backend; run by the user before merge (approved 2026-12-21)" },
  "commands": {
    "build": ["npm", "run", "build:prod"],
    "test:shop": ["npx", "jest", "--ci", "-c", "apps/shop/jest.config.ts"]
  },
  "projects": ["shop", "ui"],
  "timeoutMinutes": 30,
  "bundleGrowthFailPercent": 20,
  "ssr": { "project": "shop", "start": ["node", "dist/shop/server/server.mjs"], "port": 4999, "path": "/", "host": "shop.example.com", "readyTimeoutSeconds": 60 },
  "acceptedPeers": [{ "name": "ng-legacy-lib", "approvedBy": "user", "reason": "abandoned, its two screens tested by hand" }],
  "fleet": [{ "name": "orders-remote", "path": "../orders" }],
  "allowedDiffPatterns": [{ "kind": "explicit-any", "pattern": "as any", "file": "src/legacy/bridge.ts", "approvedBy": "user", "reason": "typed in hop 22 cleanup" }]
}
```

Commands are arrays (no shell parsing). `commands.<check>:<project>` overrides one project. Every skip and every allowed pattern is an exception: it needs the user's approval and a log line.

## Reading a failed gate

`hop-N.json` lists `problems` (blocking) and `notes` (information). Work on one problem at a time:

1. Open the log named in the problem.
2. Find the first error, not the last.
3. Check `references/troubleshooting.md` and the hop file's failure table.
4. Fix, commit, run `verify.mjs --hop N --only <check>` until that check passes, then the full gate.
5. Log each attempt: hypothesis, change, result.

Never rerun a failed test until it passes. Find out first whether the upgrade made it unstable (`troubleshooting.md`, Test failures).

## Coverage gate

`coverage.mjs --hop N` exits 0 only when every checklist item is `done` (with a note) or `na` (with a reason). Items come from the update guide data for the hop, the automatic migrations, and project-specific items. Items whose conditions do not match the project (for example Material items without Material) start as `na`.

```
node <skill>/scripts/coverage.mjs --hop 17 --list open
node <skill>/scripts/coverage.mjs --hop 17 --set guide:<id> --status done --note "removed mutate() in 3 files"
node <skill>/scripts/coverage.mjs --hop 17 --set guide:<id> --status na --reason "no NgSwitch in the codebase (rg found 0)"
node <skill>/scripts/coverage.mjs --hop 17 --set-all-source migration --status done --note "reviewed each migration commit"
```

A reason must be checkable: name the search you ran or the file you read.

## What gates cannot prove

Gates prove that the project installs, compiles, builds, passes its own tests and renders on the server. They do not prove runtime behavior that tests do not cover. Weak test suites give weak gates: say so in the report, and list the user journeys a human must check.

## Sources

- https://angular.dev/tools/cli/build
- https://angular.dev/guide/testing
- https://angular.dev/guide/ssr
- https://angular.dev/best-practices/security
