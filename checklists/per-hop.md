# Per-hop checklist (Phase 3)

Copy into the reply for each hop and keep it current. `<N>` is the target major of the hop.

```
Hop v<N-1>→v<N>:
- [ ] state.json read; hop is next; tree clean; on the migration branch
- [ ] Hop file read: references/hops/v<N-1>-to-v<N>.md (requirements, commands, manual items, failures)
- [ ] Blockers from the plan cleared (deps-check, cross-hop rules for this hop)
- [ ] diagnose.mjs --scan --hop <N> run; each known problem handled or ruled out (logged)
- [ ] Node/TypeScript ranges OK (switch approved if needed)
- [ ] Packages the plan puts before the hop updated, own commits
- [ ] Core update run with --create-commits, with every package the plan lists in that command (or nx migrate + install + run-migrations)
- [ ] Each migration commit read; surprising changes noted in the log
- [ ] Material/CDK updated with the packages the plan lists in that command (if used)
- [ ] NgRx and the other packages the plan puts after core updated, one family per commit
- [ ] Normal install run after the last update command, lockfile committed if it changed; frozen install passes
- [ ] Manual items done (search hints used, each change committed)
- [ ] verify.mjs --hop <N> passed (attempts: _/3 per distinct failure)
- [ ] coverage.mjs --hop <N> at 100% (done with notes, n/a with checkable reasons)
- [ ] .migration/ committed; tag migration/v<N>-green
- [ ] User told: hop green, what changed, anything to check by hand
```

## Stops inside a hop

- A dependency with no version for this major.
- A migration that fails and cannot be re-run cleanly.
- The third failed attempt on the same gate failure.
- A change to a published library's public API.
- A behavior change listed in the hop file (defaults, router, change detection, SSR).

## Optional migrations

Listed in the hop file as "optional: run only with approval". Ask once per migration; when approved, run it as its own step after the hop is green, with its own gate.
