# Lazy-loaded routes

## Schematic

`@angular/core:route-lazy-loading-migration` (alias `route-lazy-loading`), in the collection from 18.x on (present in 18.2.14). Option: `path`.

```
<prefix> ng generate @angular/core:route-lazy-loading --path=<dir>
```

It changes routes that reference standalone components eagerly (`component: X`) to `loadComponent: () => import(...)`. Components that are not standalone are skipped: run the standalone migration first.

## Review points

- Bundle: the initial bundle should shrink and new lazy chunks appear. The gate's bundle check uses total size, which may grow slightly because of chunk overhead; explain the change in the log.
- Guards, resolvers and `data` stay on the route.
- Prefetching: lazy routes load on navigation; if the user needs instant navigation for some routes, suggest `withPreloading(PreloadAllModules)` or a custom strategy (their choice).
- E2E: the first navigation to a lazy route is slower; e2e timeouts may need waiting for the page, not longer sleeps.

## Older lazy-loading syntax

String `loadChildren: './x.module#XModule'` was replaced by dynamic `import()` during the hops (v8 guide item, removed in v13). It is not modernization.

## Sources

- https://angular.dev/reference/migrations/route-lazy-loading
- https://angular.dev/guide/routing/define-routes
- https://unpkg.com/@angular/core@22.3.4/schematics/collection.json
