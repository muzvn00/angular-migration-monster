# Troubleshooting

General failures that are not tied to one hop. For hop-specific errors, read the failure table in the hop file first.

## Contents

- Known failures first
- The fix loop
- Install and peer dependencies
- ng update failures
- TypeScript errors
- Template errors
- Builder and bundler errors
- Test failures
- SSR failures
- Environment
- Sources

## Known failures first

`data/known-issues.json` holds failures that real projects reported, with cause, fix, the hops they appear on and the source. Use it through the script:

```
node <skill>/scripts/diagnose.mjs                       # logs of the checks that failed in the last gate
node <skill>/scripts/diagnose.mjs --log update.log      # output of a failed ng update, nx migrate or install
node <skill>/scripts/diagnose.mjs --scan --hop 22       # before a hop: conditions in this project that lead to a known failure
node <skill>/scripts/diagnose.mjs --scan --modernize    # before the Phase 4 schematics
node <skill>/scripts/diagnose.mjs --search "tsconfig"   # search the list
```

- A match is a lead. Confirm the cause in this project before changing anything.
- "ask the user before applying this fix" means golden rule 6 or 9 applies.
- "reported by users only" means nobody from the project confirmed the cause.
- "fixed in" is the first choice: a newer patch of the same major beats a workaround.
- No match: search the issue tracker of the package named in the error for the exact message and the target major, and prefer answers from its maintainers. Log the link.

## The fix loop

1. One failure at a time. Start with the first error in the log.
2. Write a hypothesis in the log before changing anything.
3. Make the smallest change that tests the hypothesis; commit it.
4. Run only the failing check (`verify.mjs --hop N --only <check>`).
5. Three attempts on the same failure without progress → stop and ask the user. Show the error, the attempts and what you think is needed.

Do not "fix" by loosening rules (golden rule 6). If the only fix you can find is an exception, ask for it.

## Install and peer dependencies

| Symptom | Cause | Fix |
|---|---|---|
| `ERESOLVE unable to resolve dependency tree` (npm 7+) | A package's peer range does not allow the new Angular | `deps-check.json`: update that package where the plan puts it, or stop and ask |
| Frozen install fails after `ng update` | Lockfile not updated with the package manager in use | Run the normal install once, commit the lockfile, then the frozen install |
| Two lockfiles | Mixed package managers | Use the one `detect.mjs` picked; ask before deleting the other |
| `postinstall` fails | Old tools (`ngcc`, `husky` v4, native modules) | Remove `ngcc` from v16 on; update other tools; ask before removing hooks |
| Private registry 401/403 | Missing auth for `npm view`/install | Ask the user to log in; never read or write tokens |

## ng update failures

| Symptom | Fix |
|---|---|
| `Repository is not clean` | Commit or stash first; never `--allow-dirty` |
| `Package "x" has an incompatible peer dependency` | Put `x` in the same `ng update` command, at the version for this hop. See "Peer dependency errors during update" in `execution.md` |
| `Migration failed` with a stack trace | Run again with `--verbose`; read the migration source in `node_modules/<pkg>/schematics`; fix the input file if it cannot be parsed; re-run with `--migrate-only --name <migration>` |
| The CLI version in use is old | Make sure the command runs through the project (`npx --no-install`, `pnpm exec`); a global CLI is ignored when a local one exists |
| Update to a major that does not exist yet for a package | Wait or stop and ask; do not use `--next` |

## TypeScript errors

- Errors in `node_modules/*.d.ts`: a dependency is too old for the new TypeScript. Update the dependency; `skipLibCheck` is an exception that needs approval.
- New strictness errors in app code: fix them. Count them first; if there are hundreds, show the user the count and a plan (by folder, one commit each).
- `Cannot find module` after an update: an entry point moved or was removed; check the hop file and the package changelog.

## Template errors

- Strict template errors appear when a version enables stricter checks (Ivy in v9, host bindings in v21, `strictTemplates` default in v22). Fix the template or the component type. Disabling the check is an exception.
- Unknown element or property: a module or standalone import is missing; with standalone default (v19+) a declaration without `standalone: false` cannot be declared in a module.

## Builder and bundler errors

- Custom webpack builders (`@angular-builders/custom-webpack`, `ngx-build-plus`) must be on the major that matches Angular. Their version usually follows Angular's major.
- Webpack 5 (v12+): Node polyfills are no longer automatic.
- esbuild `application` builder: CommonJS-only dependencies, `require` calls, and webpack-specific loaders do not work. That is why the builder switch is a separate optional step.
- Sass: deprecation warnings are not errors; record them for later. Errors on `@import` paths: check `stylePreprocessorOptions.includePaths`.

## Test failures

- Compare with `baseline.json`: is it new?
- A test that fails only sometimes is not proof of an old flaky test, and a second run that passes is not a fix. Jasmine runs in random order: put the suspected specs in a fixed order (`random: false`, or the same `seed`) and run them on the previous green tag and on this hop. Fails only on this hop: the upgrade caused it. Fails on both: old, show it to the user.
- Timing changes are common across hops (change detection rounds, effects, `fakeAsync` flush, router microtasks). Fix the test by waiting for stability (`await fixture.whenStable()`), not by adding sleeps or skipping.
- Karma cannot start Chrome in CI or containers: use `ChromeHeadless` (a custom launcher with `--no-sandbox` only inside containers, with approval).
- Jest: `jest-preset-angular` must accept the Angular major; its majors do not follow Angular's (see `ecosystem/testing.md`).

## SSR failures

- 400 from v22, or a client-rendered page with status 200 from 19.2.21/20.3.17/21.1.5: host validation. Configure `allowedHosts`; behind a proxy, `trustProxyHeaders`.
- `window is not defined` / `document is not defined`: browser-only code runs on the server; guard with `isPlatformBrowser` or `afterNextRender`.
- Server bundle path changed after the builder changed: set `ssr.start` in `gate.config.json`.

## Environment

- Node outside the hop's range: switch Node (ask first). Engines errors mean the same.
- Windows paths and shells: the scripts handle quoting; when a project script uses POSIX shell syntax, run the gate in WSL or Docker if the user prefers, and say a Linux result does not prove Windows.
- Out of memory during builds: `NODE_OPTIONS=--max-old-space-size=8192` for the run (not committed without approval).

## Sources

- https://angular.dev/cli/update
- https://docs.npmjs.com/cli/commands/npm-install
- https://angular.dev/tools/cli/build-system-migration
- https://angular.dev/best-practices/security
- https://angular.dev/guide/ssr
