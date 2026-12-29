# Contributing

Issues and pull requests are welcome.

1. Fork the repository and create a branch from `main`.
2. Make your change. Version facts must come from `data/` and official sources, not from memory.
3. Run `node scripts/selftest.mjs`.
4. Open a pull request that says what changed and why.

## Hop files

Edit hand-written sections only. `node scripts/refresh-data.mjs` rewrites `data/versions.json`, `data/update-guide.json`, `data/hops.json` and the `GENERATED` blocks, so manual changes there are lost.

## Known failures

`data/known-issues.json` is hand-written. Add an entry only for a failure someone really met, with a link to the issue or the official docs.

| Field | Meaning |
|---|---|
| `id`, `title` | Short and unique |
| `from`, `to` | Target majors of the hops where it is seen; `to: null` when it still happens |
| `stage` | `update`, `install`, `build`, `test`, `serve`, `runtime` or `modernize` |
| `match` | Regular expressions for the output. Narrow enough to match no other entry |
| `sample` | A line of real output that `match` finds; the self-test checks it |
| `scan` | Conditions in the project: `file` and `content` patterns, `dep` (with `below`), `encoding`, `hops` |
| `cause`, `fix` | Plain words. Prefer the version that fixes it over a workaround |
| `fixedIn` | The release with the fix, from the changelog |
| `ask` | `true` when the fix weakens a check or changes the project setup |
| `evidence` | `maintainer`, `docs`, `reproduced` when you saw it yourself and the package source explains it, or `reported` when no maintainer confirmed the cause |

## Reporting a bug

Include the Angular version you started from, the target version, your package manager and the failing command with its output. Remove secrets and private code first.
