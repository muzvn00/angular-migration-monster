# Server-side rendering

## Contents

- Packages over time
- Universal to @angular/ssr (v16 to v17)
- Host validation
- Hydration changes
- Gate
- Sources

## Packages over time

| Angular | SSR packages |
|---|---|
| 2–16 | `@angular/platform-server` + `@nguniversal/*` (express-engine, builders) |
| 17+ | `@angular/ssr` (CLI package) + `@angular/platform-server` |

`@nguniversal/*` majors follow Angular up to 16. Update them with `ng update @nguniversal/express-engine@<N>` in each hop up to v16 (the v8→v9 guide item asks for it explicitly).

## Universal to @angular/ssr (v16 to v17)

The CLI v17 migrations `replace-nguniversal-builders` and `replace-nguniversal-engines` run with `ng update @angular/cli@17`. After them:

1. `rg "@nguniversal"` must return nothing in code, `angular.json` and `package.json`.
2. Compare `server.ts` with the one the v17 CLI generates for a new project (engine setup, `dist` paths, static file serving, `APP_BASE_HREF`). Keep custom middleware.
3. Builders: the migration moves `@nguniversal/builders:*` targets to the CLI builders.
4. Run the SSR smoke check.

## Host validation

The SSR engines validate the request host. History, from the Angular CLI changelog:

| Version | Behavior |
|---|---|
| 19.2.21, 20.3.17, 21.1.5 | Host validation added. A request with a host that is not allowed falls back to **client-side rendering with HTTP 200**. Easy to miss: the page still loads. |
| 19.2.25, 20.3.25, 21.2.9 | `trustProxyHeaders` option added (use `X-Forwarded-*` headers from a trusted proxy). |
| 22.0.0 | A failed validation returns **HTTP 400**. `allowedHosts` must be configured. CLI migration `trust-proxy-headers` adds the option where needed. |

For every SSR project, from the first of those versions on:

- Configure `allowedHosts` with the production host names (ask the user for them; do not guess). The guide item for 21.1.5 covers `CommonEngine` users.
- Behind a reverse proxy or CDN, configure `trustProxyHeaders` (only when the proxy is trusted).
- Set `ssr.host` in `gate.config.json` to a production host so the smoke check tests the real configuration.

## Hydration changes

- v17: `withNoDomReuse` removed; use `ngSkipHydration` or remove `provideClientHydration`.
- v22: incremental hydration is the default; the `incremental-hydration` migration adds `withNoIncrementalHydration()` to keep the old behavior. Removing it later is modernization.
- `CommonEngine` is deprecated in v22: move to `AngularNodeAppEngine` / `AngularAppEngine` as a separate, approved step.
- XHR in `@angular/platform-server` is deprecated in v22 and intended for removal in v23; use the default fetch backend on the server.

## Gate

The SSR smoke check (see `verification-gates.md`) fails when the page has no Angular-rendered markup even with HTTP 200, so the silent fallback is caught. Also ask the user to check one page with "view source" in a deployed environment before merging.

## Sources

- https://angular.dev/guide/ssr
- https://angular.dev/best-practices/security#configuring-trusted-proxy-headers
- https://github.com/angular/angular-cli/blob/main/CHANGELOG.md
- https://angular.dev/update-guide?v=21.0-22.0&l=3
