# Control flow migration

## Schematic

`@angular/core:control-flow-migration` (alias `control-flow`), in the collection from 17 on. Options in 22.3.4: `path` (default `./`), `format` (default `true`).

```
<prefix> ng generate @angular/core:control-flow --path=<dir>
```

It rewrites `*ngIf`, `*ngFor` and `*ngSwitch` to `@if`, `@for` and `@switch`.

**Note:** the v21 update runs `control-flow-migration` automatically as a required migration (see `references/hops/v20-to-v21.md`). On v21 and later this page is only for files the update could not migrate and for review.

## Review points

- `@for` requires `track`. The migration uses the `trackBy` function when there is one, otherwise it tracks by identity (`$index` or the item). For lists that are re-created (HTTP reloads), track by a stable id, or DOM and component state is rebuilt on every reload.
- `*ngIf="x as y"` and `else` templates become `@if (x; as y) { } @else { }`. Check that template references still resolve.
- `ng-template` blocks used only by the old directives are removed; others stay.
- Formatting changes are large: `format: true` reformats migrated templates. Keep the formatting in the same commit, separate from manual fixes.
- After migration, `NgIf`, `NgFor`, `NgSwitch` and `CommonModule` imports may be unused: run `cleanup-unused-imports` (19.x+) or `common-to-standalone-migration` (21.x+).

## Gate

Standard gate plus a manual check of lists with add/remove/reorder actions.

## Sources

- https://angular.dev/guide/templates/control-flow
- https://angular.dev/reference/migrations/control-flow
- https://unpkg.com/@angular/core@22.3.4/schematics/collection.json
