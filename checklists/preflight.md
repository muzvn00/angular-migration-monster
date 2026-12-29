# Preflight checklist (Phase 0)

Copy into the reply and tick each item. Any "no" is a stop: tell the user and wait.

```
Preflight:
- [ ] Project root found (package.json with @angular/core or angular)
- [ ] Git repository (if not: ask the user to init and commit; rollback depends on it)
- [ ] `git status --porcelain` is empty (never --allow-dirty)
- [ ] The agent may use the network and write to .git (installs, commits, tags); if not, the user granted it
- [ ] Current branch noted in the log; migration branch created or checked out: migration/angular-v<from>-to-v<to>
- [ ] Package manager detected from the lockfile; only one lockfile (or the user chose one)
- [ ] Node version noted; inside the range of the CURRENT Angular major (or a switch was proposed and approved)
- [ ] Dependencies install with a frozen lockfile, without --force / --legacy-peer-deps
- [ ] Private registry access works if .npmrc names one (the user logs in; never read tokens)
- [ ] .migration/ will be committed (or the user said where to keep it)
- [ ] The user knows nothing will be pushed or published without asking
```

Then run `detect.mjs` (Phase 1).

## Notes

- The skill itself is installed in the project (`.claude/skills/`, `.agents/skills/`): the scripts ignore it, but an untracked copy makes the tree dirty, and Nx and Jest pick up its sample apps. Suggest moving it to the user's personal skills folder.
- A project with uncommitted work: never stash or commit for the user without asking.
- A monorepo with several Angular apps in different folders and different `package.json` files: each folder with its own `package.json` is a separate migration with its own `.migration/`. Ask which one to start with.
- Long-running work: tell the user that progress survives a new session through `.migration/state.json`.
