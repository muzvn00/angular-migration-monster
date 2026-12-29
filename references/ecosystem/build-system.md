# Build system and builders

## Builders over time

| Builder | Package | Notes |
|---|---|---|
| `browser` (webpack) | `@angular-devkit/build-angular` | Default for apps until v17 new projects; existing projects keep it. Deprecated in v22 with the other webpack builders. |
| `browser-esbuild` | `@angular-devkit/build-angular` | Transitional esbuild builder with the `browser` options. |
| `application` (esbuild + Vite dev server) | `@angular-devkit/build-angular`, then `@angular/build` | Default for new projects from v17. Builds browser and server together. |
| `ng-packagr` | `@angular-devkit/build-angular` / `@angular/build` | Libraries. v22.3 adds an optional `use-library-builder` migration to `@angular/build:library`. |
| `server`, `app-shell`, `prerender` | `@angular-devkit/build-angular` | Folded into `application` options. |

Every builder change that the update does not make automatically is **optional and separate**: the plan puts it after the target is reached (or between hops if the user wants), with its own gate.

## Moving to the application builder

The CLI ships an optional migration (`use-application-builder`, listed in hops v17→v18 and later):

```
<prefix> ng update @angular/cli --name use-application-builder --migrate-only
```

Set `NG_DISABLE_VERSION_CHECK=1` for it (see "Optional migrations" in `execution.md`).

Before running it, check:

- Custom webpack configs (`@angular-builders/custom-webpack`, `ngx-build-plus`, `webpack.config.js`): the esbuild builder does not read them. Each customization needs an equivalent (esbuild plugins via a community builder, `define`, `externalDependencies`, or removal). Ask the user.
- Module Federation (webpack): moving to esbuild means Native Federation. That is a project of its own; see `micro-frontends.md`.
- CommonJS dependencies: warnings or errors; `allowedCommonJsDependencies` still exists.
- Output paths change (`dist/<app>/browser`, `dist/<app>/server`): update deploy scripts, Dockerfiles, CI artifacts and the SSR gate.
- `import * as moment from 'moment'` followed by `moment()` fails at run time: use a default import with `esModuleInterop`.
- Top-level await in dependencies does not work with zone.js. tsconfig `paths` do not apply to imports made inside node_modules, so Node polyfills need the `browser` field of package.json.
- Set `"outputPath": { "base": "dist/app", "browser": "" }` to keep the old folder when there is no SSR.
- The `server` target must have its own `main`: with the browser's file the migration stops with `Path "src/main.ts" does not exist`.
- Karma still works with the application builder for tests in recent majors; Vitest moves are separate (`testing.md`).

After the migration: full gate, bundle size comparison (expect a change; explain it), SSR smoke check.

## Custom webpack builders during hops

Keep them as long as the project uses webpack. Their majors follow Angular's. Update them where the plan puts them: `ngx-build-plus` in the same command as core (strict peer on build-angular), `@angular-builders/custom-webpack` right after. If a builder has no version for the next major, stop and ask (it may be the moment to move to `application`).

## Other build notes

- v8: differential loading (ES5 + ES2015) decided by browserslist.
- v10: CommonJS warnings.
- v12: webpack 5 only; `inlineCritical` defaults to true.
- v13: persistent cache in `.angular/cache` (git-ignore it).
- v22: `ng serve` prefers the `PORT` environment variable.

## Sources

- https://angular.dev/tools/cli/build-system-migration
- https://angular.dev/tools/cli/build
- https://github.com/angular/angular-cli/blob/main/CHANGELOG.md
- https://unpkg.com/@schematics/angular@22.3.2/migrations/migration-collection.json
