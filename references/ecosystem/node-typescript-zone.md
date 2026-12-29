# Node.js, TypeScript and zone.js

## Where the ranges come from

Each hop file's Requirements table is generated from angular.dev/reference/versions and the npm metadata of `@angular/core`, `@angular/cli` and `@angular/compiler-cli`. When they disagree, the table shows both. Known differences:

- Angular 22 Node: docs `^22.22.3 || ^24.15.0 || ^26.0.0`; npm `engines` uses `>=26.0.0` for the last range.
- Angular 21 TypeScript: docs `>=5.9.0 <6.0.0`; `@angular/compiler-cli` 21.2.x peer allows `<6.1`. Follow the docs unless the user needs 6.0 on v21.

## Node

- Check `node --version` against the hop's range before running `ng update` (the guide repeats this in each hop).
- Switching Node is a change to the user's machine and CI: propose the command for the tool they use (`nvm use`, `fnm use`, `volta pin node@<v>`, `.nvmrc`), and ask before installing a version.
- CI: the Node version in CI files must change in the same hop. Ask before editing CI.
- This skill's scripts need Node 16+ (`refresh-data.mjs` 18+). For projects that need an older Node, keep a modern Node for the scripts and pass `--project-node <dir>` (or `AMM_PROJECT_NODE`) to `baseline.mjs` and `verify.mjs`.
- Docker: when the user prefers, run each hop's gate in a container with the hop's Node version. A Linux container result does not prove Windows behavior; say so.

## TypeScript

- `ng update @angular/core` moves TypeScript within the supported range. Never install `typescript@latest`.
- TypeScript minors add errors. Each hop's TypeScript errors are fixed in code; `skipLibCheck`, `noImplicitAny: false` or similar relaxations are exceptions.
- TypeScript 6 (v22) changes defaults: `types` is empty, so name `jasmine`, `jest` or `node`; `rootDir` is the folder of the tsconfig; side-effect imports are checked; `strict` is on. It deprecates `baseUrl`, `moduleResolution: node`, `target: es5`, `downlevelIteration`, `outFile` and the AMD, UMD and SystemJS modules (TS5101, TS5107). Fix the options. `"ignoreDeprecations": "6.0"` only delays it to TypeScript 7 and is an exception that needs approval.
- `tsconfig` changes made by migrations (`target`, `module`, `moduleResolution: bundler` in v20, `lib`) are reviewed: they can change emitted code.

## zone.js

- `@angular/core` declares a zone.js peer range per major (hop file). `ng update` moves it.
- v17: deep imports (`zone.js/dist/zone`) are replaced by `zone.js` and `zone.js/testing`.
- v21: zone-based apps must provide `provideZoneChangeDetection()`; the update adds it.
- Zoneless is modernization (`references/modernization/zoneless-onpush.md`).

## Sources

- https://angular.dev/reference/versions
- https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/
- https://registry.npmjs.org/@angular%2Fcore
- https://registry.npmjs.org/@angular%2Fcompiler-cli
- https://nodejs.org/en/about/previous-releases
