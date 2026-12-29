# Angular Material and CDK

## Contents

- Updating
- The MDC transition (v15 to v17)
- Theming
- Visual checks
- flex-layout
- Sources

## Updating

Material and CDK share Angular's major. Update them right after core in every hop:

```
<prefix> ng update @angular/material@<N> --create-commits
```

CDK is updated with it. Each Material major ships a `migration-v<N>` migration in its `migration.json` (listed in the hop files). Never put Material on a different major than core.

## The MDC transition (v15 to v17)

| Version | What exists |
|---|---|
| 15.x | MDC-based components under the normal entry points; old components under `@angular/material/legacy-*`. `ng update @angular/material@15` rewrites imports to `legacy-*` so behavior stays the same. |
| 16.x | Same as 15. Last major with `legacy-*`. |
| 17.0.0 | `legacy-*` entry points removed. |

The `mdc-migration` schematic (collection name `mdcMigration`, alias `mdc-migration`) is in the Material collection in 15, 16 and 17. It is not in 22.

Steps, on v15 or v16, after the hop is green:

1. `rg "@angular/material/legacy-" -l` to list files.
2. `<prefix> ng generate @angular/material:mdc-migration` and choose components or a directory. Do it in groups (for example forms, then tables, then dialogs), one commit per group.
3. Fix the TODO comments the schematic leaves, theme mixins and tests (DOM structure and CSS classes changed; harnesses keep working).
4. Correct the layout by hand. The old `mat-card` was a block with 16px padding; the new one is a flex column without padding, so content touches the edge and items that sat side by side stack. Put the content in `mat-card-content`, or set padding and direction in the component's own style. Tests do not notice this.
5. Visual review with the user for each group.
6. The v16→v17 hop starts only when the search in step 1 returns nothing.

## Theming

- The theming API changes across majors; follow the `migration-v<N>` changes and the guide items flagged [material].
- Material 3 theming is opt-in in later majors. Moving from M2 to M3 themes is modernization: separate step, user approval, visual review. Material 22 ships an `m3Theme` schematic; check the installed collection before suggesting it.

## Visual checks

Material updates change pixels even when tests pass. For every hop with Material: open the main screens, compare with screenshots taken in the baseline (if the user has visual tests, run them; if not, list the screens in the report as "a human must check"). Serve the production build under its real base path, and read the browser console on each screen: a failed request or a template error can hide behind a green gate.

## flex-layout

`@angular/flex-layout` was deprecated and has no new majors. Its last peer range decides the last hop it can join. Plan its replacement (CSS flexbox/grid, or a library the user chooses) before that hop, as separate commits per feature area.

## Sources

- https://github.com/angular/components/blob/main/CHANGELOG.md
- https://v15.material.angular.io/guide/mdc-migration
- https://material.angular.io/guide/theming
- https://unpkg.com/@angular/material@17.3.10/schematics/collection.json
- https://github.com/angular/flex-layout
