# Template and import cleanup

Small migrations that tidy code after the bigger ones. Each is optional, one per commit, gate after each.

| Schematic | First seen in collection | Options (22.3.4) | Does |
|---|---|---|---|
| `cleanup-unused-imports` | 19.x | none | Removes unused imports from standalone components |
| `self-closing-tags-migration` (alias `self-closing-tag`) | 19.x | `path` | `<app-x></app-x>` → `<app-x />` where possible |
| `common-to-standalone-migration` (alias `common-to-standalone`) | 21.x | `path` | Replaces `CommonModule` with the individual `@angular/common` imports used |
| `ngclass-to-class-migration` (alias `ngclass-to-class`) | 21.x | `path`, `migrateSpaceSeparatedKey` (false) | `[ngClass]` → `[class]` bindings where possible |
| `ngstyle-to-style-migration` (alias `ngstyle-to-style`) | 21.x | `path`, `bestEffortMode` (false) | `[ngStyle]` → `[style]` bindings where possible |
| `router-testing-module-migration` | 21.x | `path` | Replaces deprecated `RouterTestingModule` in tests |
| `service-migration` (alias `service`) | 22.x | `path` | Converts `@Injectable` to `@Service` where applicable |

"First seen" means present in the collection of the checked patch (19.2.19, 21.2.12, 22.3.4), not necessarily the minor that introduced it. On any version, list what is installed with:

```
<prefix> ng generate @angular/core: --help
```

or read `node_modules/@angular/core/schematics/collection.json`.

## Review points

- `ngClass` with space-separated keys (`{'a b': cond}`) is skipped unless `migrateSpaceSeparatedKey` is set; check the output if you set it.
- `ngStyle` `bestEffortMode` may change units or precedence; use it only with a visual check.
- `service-migration` changes the decorator of public services in libraries: API change, ask first. UNVERIFIED: semantics of `@Service` beyond the schematic description; read the installed version's API docs before running it.

## Sources

- https://angular.dev/reference/migrations
- https://unpkg.com/@angular/core@22.3.4/schematics/collection.json
- https://unpkg.com/@angular/core@21.2.12/schematics/collection.json
- https://unpkg.com/@angular/core@19.2.19/schematics/collection.json
