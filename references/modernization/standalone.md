# Standalone migration

Phase 4 only, on a green target version, with the user's approval. One run per commit, gate after each.

## Schematic

`@angular/core:standalone-migration` (alias `standalone`), present in the `@angular/core` collection from 15.2 on. Options in 22.3.4: `mode`, `path` (default `./`).

Run the three modes in this order, each on its own:

```
<prefix> ng generate @angular/core:standalone --mode=convert-to-standalone --path=<dir>
<prefix> ng generate @angular/core:standalone --mode=prune-ng-modules --path=<dir>
<prefix> ng generate @angular/core:standalone --mode=standalone-bootstrap --path=<dir>
```

1. `convert-to-standalone`: components, directives and pipes become standalone and import what they use. Do it per feature folder in large apps.
2. `prune-ng-modules`: removes NgModules that are now empty. Review: modules with providers or side effects are kept; check what was deleted.
3. `standalone-bootstrap`: `bootstrapApplication` instead of `bootstrapModule`, with providers moved.

After each mode: format, build, test, gate, commit. Check the schematic's output for `TODO` comments it leaves where it could not decide.

## Notes

- From v19 declarations are standalone by default and NgModule declarations carry `standalone: false`. After `convert-to-standalone` the flag is removed where no longer needed.
- Libraries: converting a published library's declarations changes its public API (modules disappear). Ask the user; keep the modules as re-export wrappers if consumers need them.
- Tests: `TestBed.configureTestingModule({ declarations: [...] })` becomes `imports: [...]`. The schematic updates many tests; fix the rest by hand.
- `common-to-standalone-migration` (from the 21.x collection) replaces `CommonModule` imports with individual imports; run it after standalone if the user wants smaller imports.
- `cleanup-unused-imports` (from the 19.x collection) removes unused standalone imports.

## Sources

- https://angular.dev/reference/migrations/standalone
- https://angular.dev/reference/migrations
- https://unpkg.com/@angular/core@22.3.4/schematics/collection.json
