# Git, rollback and resuming

## Contents

- Branch
- Commits
- Tags
- Rolling back
- Resuming in a new session
- What not to do
- Sources

## Branch

Work on `migration/angular-v<from>-to-v<to>` created from the user's current branch after a clean `git status --porcelain`. If the branch exists, check it out and read `.migration/state.json` instead of starting again.

For very long migrations the user may prefer one branch per hop (`migration/v17-to-v18`) merged one by one. Ask in Phase 2; record the choice.

## Commits

One commit per step, so each change can be reverted alone:

| Step | Commit |
|---|---|
| Each migration | Made by `ng update --create-commits` / `nx migrate --create-commits` |
| Version bumps without migrations | `chore(migration): update <pkg> to <version> (hop vN)` |
| Each manual item or fix | `fix(migration): <what> (hop vN)` |
| State and log | `chore(migration): state after hop vN` (`.migration/`) |

Follow the project's commit conventions when it has them (commitlint, Conventional Commits). Do not bypass hooks (`--no-verify`) without the user's approval. Author with the user's configured git identity.

## Tags

After a hop passes the gate and coverage: `git tag migration/v<N>-green`. Tags are local; do not push them unless asked. `verify.mjs` uses the previous green tag as the base of its diff scan.

## Rolling back

| Situation | Command |
|---|---|
| Undo one step (keeps history) | `git revert <commit>` |
| Undo the current hop before it went green | `git reset --hard migration/v<N-1>-green` (or the baseline commit for hop 1), then reinstall |
| Abandon the migration | Check out the original branch; keep the migration branch for reference |

`git reset --hard` discards work: ask first, and show what will be lost (`git log --oneline migration/v<N-1>-green..HEAD`). After any reset, run a frozen install and set the hop status in `state.json` back to `pending`.

## Resuming in a new session

1. Read `.migration/state.json`: `phase`, `currentHop`, `hops[].status`, `attempts`, `lastGate`.
2. Read the last 40 lines of `.migration/MIGRATION_LOG.md`.
3. `git status` and `git log --oneline -15` to see where work stopped. Uncommitted changes from a crashed session: show them to the user before doing anything.
4. Run `coverage.mjs --hop <N> --list open` for the current hop.
5. Tell the user where you are, then continue.

## What not to do

- No `--allow-dirty`, no force push, no rewriting history that was already pushed.
- No push, pull request or package publish unless the user asks.
- Do not delete the lockfile to "fix" an install; regenerate it only with approval and record why.

## Sources

- https://angular.dev/cli/update
- https://git-scm.com/docs/git-revert
- https://git-scm.com/docs/git-tag
