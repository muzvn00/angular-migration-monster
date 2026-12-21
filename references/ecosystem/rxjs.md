# RxJS

## Versions

Each hop file lists the RxJS range Angular accepts. From Angular 12.2 to 22 the range is `^6.5.3 || ^7.4.0`, so RxJS 7 is never required by Angular in that span. Earlier majors need RxJS 5 (v2–v5) or 6 (v6–v12.1).

## RxJS 5 to 6 (Angular v5→v6)

See `references/hops/v5-to-v6.md`: `rxjs-compat` bridge, pipeable operators, new import paths, then remove `rxjs-compat`.

## RxJS 6 to 7 (optional, from Angular 12.2)

Do it as its own step after a hop is green, never inside a hop.

1. Check that every dependency accepts RxJS 7 (`npm ls rxjs` and peer ranges in `deps-check.json`).
2. Install `rxjs@^7` with the package manager.
3. Fix breaking changes listed in the official RxJS 6→7 change summary. Common ones:
   - `toPromise()` is deprecated: use `firstValueFrom` / `lastValueFrom` (they behave differently on empty observables; choose per call).
   - Stricter types on `subscribe`, `of`, `combineLatest` etc. show up as TypeScript errors.
   - Some operators were renamed or deprecated in favor of new signatures.
4. Gate, commit.

## Interop with signals

`toSignal` / `toObservable` (`@angular/core/rxjs-interop`) and `rxResource` are modernization topics. Note the v20 rename `loader` → `stream` for `rxResource` and the v22 change to synchronous resolution of `stream` (hop files).

## Sources

- https://rxjs.dev/6-to-7-change-summary
- https://rxjs.dev/deprecations/to-promise
- https://github.com/ReactiveX/rxjs/blob/6.x/MIGRATION.md
- https://angular.dev/reference/versions
