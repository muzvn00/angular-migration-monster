# Playbook: library author

For workspaces that publish Angular libraries (`ng-package.json` found; `suggestedPlaybook: library-author`, or libraries inside a larger workspace).

## Rules for libraries

- **Public API is protected.** No renamed or removed exports, no changed signatures, no changed selectors, inputs or outputs without the user's approval. Schematics that change public API (standalone conversion, signal inputs, `inject()` in public constructors) are modernization and need approval.
- **Never publish.** Building and packing locally (`npm pack`) is fine; publishing is the user's step.
- **Libraries before apps** in every hop.

## Peer dependency ranges

At each hop the library's `package.json` `peerDependencies` on `@angular/*` must include the new major. Ask the user which policy they follow:

| Policy | Example after the v22 hop |
|---|---|
| One major per library release | `"@angular/core": "^22.0.0"` |
| Support a window | `"@angular/core": "^21.0.0 \|\| ^22.0.0"` (only if the library is tested against both) |

Widening the range claims compatibility: the gate builds and tests only against the new major. Testing the lower bound needs a separate check the user agrees to.

Bump the library's own version as the user's release policy says (usually a new major when the minimum Angular major goes up).

## Build format

- v12→v13: `"compilationMode": "partial"` in the library's production tsconfig (`update-libraries-v13`). Before v13 consumers on View Engine could not use Ivy output; from v16 View Engine output cannot be consumed at all.
- v14: secondary entry points updated by `update-libraries-secondary-entrypoints`.
- v22.3: optional `use-library-builder` migration to `@angular/build:library`, separate step with approval.

## Extra gate steps

1. Build every library (`ng build <lib> --configuration production`).
2. Pack it (`npm pack` in the output folder) and check the tarball contents match the previous release's layout (same entry points, typings present).
3. Build an app of the workspace (or a scratch app, with approval) against the packed output.
4. Run an API diff if the project has one (for example API Extractor); otherwise compare `public-api.ts` exports by hand.

## Report

List the new peer ranges, the suggested version bump and any deprecation that consumers must handle.
