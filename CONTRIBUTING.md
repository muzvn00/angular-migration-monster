# Contributing

Issues and pull requests are welcome.

1. Fork the repository and create a branch from `main`.
2. Make your change. Version facts must come from `data/` and official sources, not from memory.
3. Run `node scripts/selftest.mjs`.
4. Open a pull request that says what changed and why.

## Hop files

Edit hand-written sections only. `node scripts/refresh-data.mjs` rewrites `data/*.json` and the `GENERATED` blocks, so manual changes there are lost.

## Reporting a bug

Include the Angular version you started from, the target version, your package manager and the failing command with its output. Remove secrets and private code first.
