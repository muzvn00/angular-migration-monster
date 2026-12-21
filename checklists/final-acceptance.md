# Final acceptance checklist (Phase 5)

```
Final acceptance:
- [ ] Every hop in state.json is green and tagged
- [ ] Optional steps the user approved are done and gated (RxJS 7, application builder, Vitest, ...)
- [ ] Phase 4 modernization done or explicitly declined (log line)
- [ ] Final gate on the target: verify.mjs passes with no --only
- [ ] Clean install from scratch (delete node_modules, frozen install) passes
- [ ] No unapproved exception in the diff since the baseline (verify.mjs --base <baseline commit>)
- [ ] CI files use the new Node version (changed with the user's approval) or the user was told to change them
- [ ] report.mjs run; MIGRATION_REPORT.md reviewed for wrong or missing items
- [ ] "A human must check" list given to the user (runtime journeys, SSR in a deployed environment, visual Material changes, performance, federation fleet)
- [ ] Nothing pushed, no PR opened, no package published unless the user asked
```

## Hand-over message

Tell the user, in a few lines:

1. From and to versions, number of hops, branch name, tags.
2. What was automatic and what was manual (counts from the report).
3. Approved exceptions and pre-existing failures.
4. What they must check by hand before merging.
5. Recommended next steps (deprecations to clear before the next Angular major, optional modernization).
