# Third-party libraries

## Contents

- deps-check.mjs
- Reading the result
- Order of updates
- No compatible version
- Peer range tricks
- patch-package and forks
- Sources

## deps-check.mjs

```
node <skill>/scripts/deps-check.mjs --to <major>
```

For every dependency that is not part of Angular itself, it reads all published versions with `npm view` (through the project's registry configuration) and, for each target major of the plan, finds:

- `currentAccepts`: whether the installed version's Angular peer range already allows that major.
- `best`: the latest version whose peer range allows that major.
- `move` and `version`: where in the hop the package changes, walking the hops in order: `none`, `before` (a version accepts both majors), `with` (same command as core), `material` (same command as Material/CDK), `after`, `blocked`, or `replaced` (Universal, codelyzer).
- `needs`: other peers of that version the project does not meet yet, for example a newer Jest.
- `openEnded`: the range has no upper bound (for example `>=14`): it allows the major on paper but was not necessarily tested with it.
- `blockedAt`: the first major with no compatible version.
- `deprecated`: the npm deprecation message, if any.

It writes `.migration/deps-check.json`, which `plan.mjs --force-replan` folds into the plan.

## Reading the result

| Case | Action |
|---|---|
| `move` is `none` | Nothing for this hop. |
| `move` names a place | Update it there, to `version`; read its changelog between the two versions and check `needs`. |
| Only `openEnded` matches | Treat as "unknown": update, gate, and test the screens that use it. Note it in the report. |
| No peer on Angular | Library without Angular peers (utilities): not blocked by Angular, but check its own peers (RxJS, TypeScript). |
| `blockedAt` = this hop | Stop and ask (below). |
| `deprecated` | Plan a replacement; list it in the report even if it still works. |

## Order of updates

The plan sets it from `move`: packages that accept both majors, then core with its strict companions, then Material/CDK with theirs, then NgRx, build plugins, UI kits and everything else. One package or one family per commit. A UI kit can change place between hops: PrimeNG has a strict CDK peer from v18.

## No compatible version

The plan stops at the hop where a package is blocked. Options to put to the user:

1. Wait for a release (check the repository for an open issue or PR).
2. Replace the package (the user chooses the replacement; this skill does not decide).
3. Remove the feature that uses it.
4. Fork or patch it, with the user's approval, and log it as an exception.
5. Force the install (`--force`/`overrides`), only with approval, logged, with an extra test of the affected screens. Last choice.

## Peer range tricks

`overrides` (npm), `resolutions` (yarn) and `pnpm.overrides` change what is installed. Adding or widening them is an exception: approval and a log line. Existing ones found by `detect.mjs` are reviewed at every hop: remove them when no longer needed.

## patch-package and forks

Patches in `patches/` are tied to exact versions. When a patched package is updated, the patch may fail to apply or become unnecessary. The plan names each patch at the hop where its package moves (patch-package, pnpm `patchedDependencies`, Yarn `patch:`). Left in place it stops the install in the middle of `ng update`. Move it out first, in its own commit, and check after the update whether the new version still needs it; ask before dropping one for good.

## Sources

- https://docs.npmjs.com/cli/commands/npm-view
- https://docs.npmjs.com/cli/configuring-npm/package-json#overrides
- https://docs.npmjs.com/cli/configuring-npm/package-json#peerdependencies
