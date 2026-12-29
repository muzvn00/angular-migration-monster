# Angular v{{FROM}} to v{{TO}}

Every hop file has the same sections. The generated block (requirements, commands, automatic migrations and the full update guide checklist) is rebuilt by `scripts/refresh-data.mjs`; everything outside it is written by hand and kept on refresh. Facts outside the block come from the sources listed at the end; anything not confirmed by an official source is marked `UNVERIFIED:` and is never applied automatically.

## Contents

- What this hop is about
- Requirements, commands, automatic migrations, update guide checklist (generated)
- Manual steps the schematics do not cover
- Deprecations to clear before the next hop
- Ecosystem notes
- Common failures and fixes
- Extra verification for this hop
- Sources

## What this hop is about

Short summary of the hop's theme and its risk level.

## Generated data

<!-- GENERATED:START -->
<!-- GENERATED:END -->

## Manual steps the schematics do not cover

Each item: what to change, how to find affected code (search pattern or AST hint), and how to confirm it.

## Deprecations to clear before the next hop

APIs deprecated by now that the next hop removes. Clear them while this hop is green.

## Ecosystem notes

Material/CDK, NgRx, SSR, builders, testing, lint, Nx, federation notes specific to this hop.

## Common failures and fixes

Failures reported by other projects, checked against this one: `node <skill>/scripts/diagnose.mjs --scan --hop <N>`.

| Symptom | Cause | Fix |
|---|---|---|

## Extra verification for this hop

Checks beyond the standard gate in `references/verification-gates.md`.

## Sources

- https://angular.dev/update-guide?v={{FROM}}.0-{{TO}}.0&l=3
- https://github.com/angular/angular/blob/main/adev/src/app/features/update/recommendations.ts
- https://angular.dev/reference/versions
