# inject() migration

## Schematic

`@angular/core:inject-migration` (alias `inject`), in the collection from 18.x on (present in 18.2.14). Options in 22.3.4:

| Option | Default | Use |
|---|---|---|
| `path` | `./` | Folder to migrate |
| `migrateAbstractClasses` | false | Also migrate abstract classes. Subclasses that call `super(...)` with arguments may break; review. |
| `backwardsCompatibleConstructors` | false | Keeps a constructor signature so code that does `new X(dep)` (often tests) keeps compiling |
| `nonNullableOptional` | false | Types `inject(X, { optional: true })` as non-nullable. Changes types; only with approval. |

```
<prefix> ng generate @angular/core:inject --path=<dir>
```

## Review points

- Field initialization order: `inject()` runs in field initializers. Fields that use another injected value must come after it. The schematic orders them; check classes with many fields.
- Classes created with `new` outside DI (tests, factories) break without `backwardsCompatibleConstructors`. Search: `rg "new \w+(Service|Store|Facade)\("`.
- `@Inject(TOKEN)` and `@Optional()`/`@Self()`/`@SkipSelf()`/`@Host()` become options of `inject()`.
- Libraries: constructor signatures of public classes are API. Ask first.

## Sources

- https://angular.dev/reference/migrations/inject-function
- https://angular.dev/api/core/inject
- https://unpkg.com/@angular/core@22.3.4/schematics/collection.json
