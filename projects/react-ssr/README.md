# The same React checkout with Next.js SSR: the server-side rendering comparison

This is the React checkout as a Next.js 16 App Router server-side rendering (SSR) app. It renders on every request: the market comes from the host, a server component fetches player and eligibility and imports the locale's translations **on the server**, and the HTML arrives with the form and live data. The browser then hydrates and runs the host handshake before Ready.

**When to use this:** the page depends on the request (session, personalisation, content that can't be enumerated at build time), and you can run and pay for a server on every request. If the content is predictable per market × locale × journey, the [prerender wrapper](../react-ssg) gets the same first paint from a CDN, without migrating the SPA to Next.js.

## How it works

```
server, per request                              browser
───────────────────                              ───────
proxy: forward the query to the root layout      monitoring (instrumentation-client.ts, first)
layout: <html lang> and theme from host + query  hydrate (method chunk preloaded by next/dynamic)
page (server component): headers() + searchParams
  → page model → player, eligibility,           settings handshake with the host
    translations (one parallel group)
  → payments, URL settings applied               Ready (once: hydrated AND handshake done)
render the client checkout with the data
  (its own i18next instance, from the messages)
Server-Timing: render;dur=…, api;dur=…
```

- **The same UI.** These folders are byte-identical copies of the React SPA's, kept in sync by `scripts/check-sync.ts`:
  - [`src/components`](src/components)
  - [`src/theme`](src/theme)
  - [`src/services`](src/services)
  - [`src/payments`](src/payments)
  - [`src/sdk`](src/sdk)

  The Next-specific code is:
  - [`src/app`](src/app): the layout, the server page, the client checkout, and the mock API route handlers;
  - [`src/checkout`](src/checkout): the loader and the view model, the same as the Nuxt app's;
  - [`src/proxy.ts`](src/proxy.ts);
  - [`src/instrumentation-client.ts`](src/instrumentation-client.ts).
- **One optional catch-all route.** [`src/app/[[...path]]/page.tsx`](src/app/[[...path]]/page.tsx) renders every path, with `basePath: '/react-ssr'`. The browser URL is the page path (`/react-ssr/deposit?locale=…`, or `/react-ssr/v1.2.0/deposit?…` for a pinned release), and the page model comes from the host, the path and the query, as in every variant.
- **Server-side data in a server component.** The page reads `headers()` (the host) and `searchParams`, then calls [`loadCheckout`](src/checkout/load.ts).
  - Behind the edge (`API_BASE` set), the calls go to the edge's mock API over HTTP with `x-prerender-pay-origin: server`, so the network profile applies its smaller **server-to-API** latency.
  - Standalone, the calls go to this app's own mock route handlers.
  - The data is passed to the client component as props, inside the RSC payload, so **the browser makes no API calls**.
- **Translations are server-side imports.** The files live in [`src/translations/{locale}.json`](src/translations), synced from the repo's `contract/`. [`loadTranslations`](src/checkout/translations.ts) imports the page's locale on the server, in the same `Promise.all` as the two API calls, and the page passes the messages to the client checkout in its props. That's the App Router's own pattern for translations: no middleware or library routing, since the locale comes from the host and query, not from a `[lang]` segment. Only the page's locale travels to the browser, in the RSC payload with the HTML.
  - **Server only.** [`translations.ts`](src/checkout/translations.ts) imports `server-only`, as the Next.js docs recommend for a dictionary loader: the build fails if a Client Component imports it. That's how a real leak was found. The client view model read `MARKETS` from the server loader, which pulled every locale's translations into the client build as unused chunks. `MARKETS` now has its own module, [`markets.ts`](src/checkout/markets.ts). Unit tests resolve `server-only` to its no-op file, as Next.js does on the server ([`vitest.config.ts`](vitest.config.ts)).
- **i18next per request, in the client checkout.** [`CheckoutClient`](src/app/[[...path]]/CheckoutClient.tsx) makes a new i18next instance from the messages in its props and wraps the checkout in `<I18nextProvider>`. On the server that's once per request, so concurrent requests in different locales never share one. In the browser it's built from the same messages, from the RSC payload, so hydration matches and the browser makes no translations request. There's no `initReactI18next`, so no instance is shared through a module-level default ([why](../react-spa#translations-with-react-i18next)).
- **`<html lang>` needs the query in the layout.** The root layout renders `<html>`, and layouts don't receive `searchParams`. The [proxy](src/proxy.ts) (Next 16's name for middleware) forwards the query as a request header.
- **Real session, real states.** The session is known on the server, so there's no placeholder. A player without a saved bank account gets the real empty state. (The prerender wrapper can't know this at build time, so it renders a neutral state instead.)
- **Hydration as normal, then the handshake.** Host settings still arrive over `postMessage` in the browser. Ready fires once, when the hydrated default method has mounted **and** the host has answered. URL settings win over the host's, as everywhere. A method the host preselects is applied once the default method's form has mounted: its chunk can arrive after the host's answer, and switching away before then would leave Ready waiting for a form that never mounts.
- **Method chunks.** [`src/checkout/methods.ts`](src/checkout/methods.ts) uses `next/dynamic`. The form is rendered on the server, streamed into the same response, and its chunk is preloaded for hydration.
- **Client-only SDKs still need care.** The card SDK touches `window` when it's imported, and SSR breaks on that in Next.js too (`ReferenceError: window is not defined`). The shared SDK file is stubbed for the server build only, by a Turbopack loader rule with `condition: { not: 'browser' }` ([`next.config.ts`](next.config.ts), [`scripts/client-only-stub-loader.cjs`](scripts/client-only-stub-loader.cjs)). In a Next-only codebase you'd use `next/dynamic` with `ssr: false`, or import the SDK inside an effect.
- **`Server-Timing` needs a custom server.** A page can't set response headers in the App Router. [`scripts/start.ts`](scripts/start.ts) is a small custom server around Next's request handler, and its only job is this header:
  - `render;dur=…` is the time from the request to the response headers;
  - `api;dur=…` is the time the page waited for the API, handed over per request id.

  The showcase and the measurement runner read it. With the plain `next start` the header is missing, and everything else works.
- **`build-report.json`** (at `/react-ssr/build-report.json`) reports the build time, output size and client JS, and `pages: 0`: nothing is prerendered.

## What it costs

- **The i18n library.** With i18next and react-i18next, the page loads 192 KB of client JS instead of 175 KB with the old hand-rolled translator (+17 KB, compressed). LCP didn't move (624 → 628 ms), and Ready moved from 1419 to 1508 ms (+89 ms). That's the smallest change of the six, because the Next.js server compresses its JS while the other variants' JS is served uncompressed here. Importing the translations on the server instead of fetching them changed nothing measurable. Measured over 5 cold runs × 4 pages per run, so 20 loads per variant in each, 4× CPU, slow 4G ([details](../../docs/FINDINGS.md#what-the-i18n-libraries-cost)).
- **A server on every request**, with its latency, capacity, cold starts and monitoring. The static variants have none of this.
- **TTFB includes the API calls**, because the server waits for player and eligibility before it sends the shell. `Server-Timing` shows how much.
- **Hydration** downloads and runs React, the Next.js runtime and the page's client components before anything is interactive, and Ready still waits for the host. `jsBytes.client` in the build report counts every client chunk, polyfills included.
- **A framework migration.** This is a Next.js app; the SPA had to be moved into it. The [prerender wrapper](../react-ssg) leaves the SPA's source untouched.

## Run it

```bash
pnpm install
pnpm run build            # panda codegen + tsc + next build (Turbopack) → .next/ + build report
pnpm start                # http://localhost:3002/react-ssr/v1.2.0/deposit?locale=pl-PL
pnpm run dev              # next dev on :3002 (no Server-Timing)
pnpm test                 # unit tests + tests against the built app
pnpm exec playwright install chromium   # once
pnpm run test:browser     # Vitest Browser Mode against the built app
```

The market comes from the host: open `http://pl.localhost:3002/react-ssr/v1.2.0/deposit?locale=pl-PL`. `API_BASE=http://127.0.0.1:8080 pnpm start` sends the server-side calls to the edge's mock API. That's what the root `pnpm start` does, with this app on port 3002 behind the edge on 8080.

Inside the monorepo, use `pnpm -C projects/react-ssr run build` and `pnpm -C projects/react-ssr test`. Copied out of the repo, it still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - the server-side loader: page model from host and query, two parallel API calls plus the locale's translations file, URL preselection, defaults for invalid combinations;
  - the view model's bank account states, and the request's text through its own i18next instance;
  - the stub loader.
- **Server** ([`test/server`](test/server)): requests to the built app through `scripts/start.ts`, with the Host header. They check:
  - the form with live data is in the HTML;
  - concurrent requests for `pl-PL` and `el-GR` each render their own language, in the markup and in the payload;
  - the card form renders with the SDK stubbed;
  - the `Server-Timing` format;
  - the real empty state only for the player without an account;
  - URL settings are applied on the server;
  - invalid combinations get defaults;
  - the build report is served.
- **Browser mode** ([`test/browser`](test/browser)): the test page plays the host. It checks that:
  - Ready fires once after hydration and the handshake;
  - metrics arrive;
  - hydration keeps the server markup, and the real card SDK mounts in the browser;
  - the browser makes no API calls and no translations request;
  - hydration logs no warning or React error (the test first proves it can hear the frame's console);
  - a slow host delays Ready but not LCP;
  - URL settings win over the host, and the host preselection applies otherwise.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## Versions

Next.js 16.4.6 with Turbopack (the default bundler), React 19.3.1, i18next 27.2.9 and react-i18next 18.0.3 (as in the SPA), and the same Panda CSS 1.12.3, Ark UI 5.40.1 and TypeScript 6.0.3 pins as [`react-spa`](../react-spa#styling-park-ui-for-react).

- **React version.** The App Router renders with the React build that ships inside Next.js, not the `react` package in `package.json`, which Next.js uses for its peer check.
- **Panda** runs through Next's PostCSS support (`postcss.config.cjs`).
- **Build-time globals.** The shared code reads `__PRERENDER_PAY_VARIANT__`, `__APP_VERSION__` and Vite's `import.meta.env.DEV`. They're set with `compiler.define`.

## How it compares

| | [`react-spa`](../react-spa) | [`react-ssg`](../react-ssg) | This Next.js app |
|---|---|---|---|
| First HTML | Empty `#root` | The form, prerendered per market × locale × journey | The form with live data, per request |
| TTFB | A static file | A static file | Includes the server's API calls |
| LCP | ≈ Ready | At the first response | At the first response |
| Ready | After the whole chain | After the client upgrade | After hydration + handshake |
| The customer sees first | A blank frame, then a skeleton | The form, disabled until Ready | The form, unresponsive until hydrated |
| Measured, LCP / Ready ([committed run](../../docs/FINDINGS.md#the-committed-run)) | 1016 / 987 ms | 220 / 949 ms | 532 / 1390 ms |
| Infrastructure | A CDN | The same CDN | A server on every request |
| SPA source | — | Unchanged | Migrated to Next.js |

The Vue equivalent is [`vue-ssr`](../vue-ssr) (Nuxt). [`showcase`](../showcase) runs all six variants side by side.

<!-- links:further-reading -->
## Further reading

- [Read the full write-up on eduardoac.dev](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The conference talk behind this demo](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Optimising a payment frontend's critical path](https://eduardoac.dev/speaker/optimising-payment-frontend-critical-path-from-16s-to-under-3s?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:further-reading -->

<!-- links:author -->
## About the author

Created by [Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs). More talks, articles and the full write-up at [eduardoac.dev](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).
<!-- /links:author -->
