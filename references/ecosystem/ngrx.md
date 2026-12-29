# NgRx

## Updating

NgRx majors follow Angular majors. Update all `@ngrx/*` packages together, after core and Material, with:

```
<prefix> ng update @ngrx/store@<N>
```

`ng update @ngrx/store` updates the other `@ngrx/*` packages through its package group. NgRx N accepts Angular N only, but `ng update` lets the old NgRx pass while core moves one major, so it follows core in its own command. Until then the project is not installable with strict peers: do not stop between the two. Exception: from v22 on a project with `@ngrx/router-store` needs `@ngrx/store@<N>` in the core command itself; the plan writes it that way. If NgRx has not published major N yet, stop and ask before the hop: do not force the old major onto the new Angular.

Use the newest patch of the major, never N.0.0: the 18.0.0 migration broke import lines, fixed in 18.0.1.

## Migrations shipped by @ngrx/store

From `@ngrx/store` `migration.json` (the hop files list them per hop):

| Hop | Migrations |
|---|---|
| v7→v8 | `ngrx-store-migration-02`, `ngrx-store-migration-03` |
| v12→v13 | `ngrx-store-migration-13-beta`, `ngrx-store-migration-13-rc` |
| v14→v15 | `ngrx-store-migration-15-2-0` |
| v15→v16 | `ngrx-store-migration-16-0-0-beta` |
| v17→v18 | `ngrx-store-migration-18-beta` |

There are none for 17 and 19 to 22: those updates are version bumps plus the changelog's breaking changes.

## Things to check after each NgRx update

- Read the NgRx changelog for the major: deprecated APIs (for example selector props, `createEffect` options) are removed in later majors.
- Store tests (`provideMockStore`, `MockStore`) and effects tests (`provideMockActions`). From 13.0.2 on `MockStore` no longer resets mocked selectors after each test: add the reset of the v13 guide, or tests fail at random (`ngrx-mockstore-leak`).
- Strict runtime checks: they can raise errors in development builds after an update.
- RxJS: NgRx 6 needs RxJS 6; later majors accept RxJS 7. Check the peer range before an RxJS step.

## Modernization (only on request)

Signal Store, `createFeature` or standalone `provideStore`/`provideEffects` are modernization. Do not introduce them during a hop.

## Sources

- https://ngrx.io/guide/migration
- https://github.com/ngrx/platform/issues/4406
- https://github.com/ngrx/platform/blob/main/CHANGELOG.md
- https://unpkg.com/@ngrx/store@18.1.1/migrations/migration.json
- https://registry.npmjs.org/@ngrx%2Fstore
