# Signal inputs, outputs and queries

## Schematics

All in the `@angular/core` collection from 19.x on (present in 19.2.19 and 22.3.4):

| Schematic | Aliases | Options (22.3.4) |
|---|---|---|
| `signal-input-migration` | `signal-inputs`, `signal-input` | `path`, `analysisDir`, `bestEffortMode` (false), `insertTodos` (false) |
| `output-migration` | `outputs` | `path`, `analysisDir` |
| `signal-queries-migration` | `signal-queries`, `signal-query` | `path`, `analysisDir`, `bestEffortMode` (false), `insertTodos` (false) |
| `signals` | none | `migrations` (`inputs`, `outputs`, `queries`), `path`, `analysisDir`, `bestEffortMode`, `insertTodos` |

Run them one at a time (inputs, then outputs, then queries), each in its own commit with a gate. The combined `signals` schematic is fine for small apps if the user prefers one commit.

```
<prefix> ng generate @angular/core:signal-input-migration --path=<dir> --insert-todos
<prefix> ng generate @angular/core:output-migration --path=<dir>
<prefix> ng generate @angular/core:signal-queries-migration --path=<dir> --insert-todos
```

## Safe mode first

By default the migrations skip inputs and queries they cannot convert safely (for example inputs written to inside the component, or used in ways that cannot be read as a signal). `--insert-todos` leaves a comment explaining why. `--best-effort-mode` converts more and may break code: use it only with approval, and only per folder.

## Review points

- Reads become calls: `this.value` → `this.value()`. Templates too. Tests that set inputs directly must use `fixture.componentRef.setInput()`.
- `@Output()` → `output()`: `.emit()` stays; code that subscribed with RxJS operators on the `EventEmitter` must change (`outputToObservable`).
- Libraries: changing inputs/outputs of a published component is an API change for consumers. Ask first.
- `analysisDir` widens the analysis (for example to a whole workspace) so references in other projects are updated too.

## Sources

- https://angular.dev/reference/migrations/signal-inputs
- https://angular.dev/reference/migrations/outputs
- https://angular.dev/reference/migrations/signal-queries
- https://unpkg.com/@angular/core@22.3.4/schematics/collection.json
