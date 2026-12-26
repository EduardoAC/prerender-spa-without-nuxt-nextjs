# The same Vue checkout with Nuxt 4 SSR: the server-side rendering comparison

This is the Vue checkout as a Nuxt 4 server-side rendering (SSR) app. It renders on every request: the market comes from the host, player and eligibility are fetched **on the server**, translations come from `@nuxtjs/i18n`, and the HTML arrives with the form and live data. The browser then hydrates and runs the host handshake before Ready.

**When to use this:** the page depends on the request (session, personalisation, content that can't be enumerated at build time), and you can run and pay for a server on every request. If the content is predictable per market × locale × journey, the [SSG wrapper](../vue-ssg) gets the same first paint from a CDN.

## How it works

```
server, per request                              browser
───────────────────                              ───────
host + /{page} + ?locale → page model           monitoring (client plugin, first)
player, eligibility (one parallel group)         the locale's messages (@nuxtjs/i18n route)
payments resolution, URL settings applied        hydrate (default method chunk preloaded)
setLocale on this request's vue-i18n            settings handshake with the host
render the form with live data                   Ready (once: hydrated AND handshake done)
Server-Timing: render;dur=…, api;dur=…
```

- **The same UI.** [`src/components`](src/components), [`src/theme`](src/theme), [`src/services`](src/services), [`src/payments`](src/payments) and [`src/sdk`](src/sdk) are byte-identical copies of the Vue SPA's, kept in sync by `scripts/check-sync.ts`. The Nuxt-specific code is [`src/app.vue`](src/app.vue), [`src/checkout`](src/checkout), two plugins, and the Nitro plugin and routes in [`server/`](server) (`Server-Timing`, the mock API, the build report).
- **No router.** Nuxt runs without `pages/`, so every path renders `app.vue`. The browser URL is the page path (`/vue-ssr/deposit?locale=…`, or `/vue-ssr/v1.2.0/deposit?…` for a pinned release), and the page model comes from the host, the path and the query, as in every variant.
- **Server-side data.** [`src/checkout/load.ts`](src/checkout/load.ts) runs inside `useAsyncData`, in the plugin [`src/plugins/01.checkout.ts`](src/plugins/01.checkout.ts). Behind the edge (`API_BASE` set), it calls the edge's mock API over HTTP with `x-prerender-pay-origin: server`, so the network profile applies its smaller **server-to-API** latency. Standalone, it calls this server's own mock routes. The result goes into the Nuxt payload, so **the browser makes no API calls**.
- **Translations with `@nuxtjs/i18n`**, the official module, configured in [`nuxt.config.ts`](nuxt.config.ts) only. There's no `i18n/i18n.config.ts`: the module loads that file in a round trip of its own before the messages, and every option it would hold is a default here (the Composition API) or only silences warnings that complete keys never trigger (`scripts/check-i18n.ts` makes sure of that). The files live where the module looks for them, [`i18n/locales/{locale}.json`](i18n/locales), synced from the repo's `contract/`. The module gives every request its own vue-i18n instance, so two requests in different locales never share one.
  - **`strategy: 'no_prefix'` and no browser detection**, because the locale comes from the page model (host and `?locale=`), not from the route or `Accept-Language`. The checkout plugin calls `$i18n.setLocale(page.locale)` after the server-side load, and it runs after the module's plugins (`dependsOn`).
  - **Lazy, per locale.** Each locale file is loaded only when that locale is set. In the browser, the module fetches the page's messages from its own route (`/vue-ssr/_i18n/{hash}/{locale}/messages.json`) before hydrating: one small, cacheable request, for the page's locale only. A browser test asserts exactly that request and no other.
  - **Typed keys.** [`src/types/i18n-messages.d.ts`](src/types/i18n-messages.d.ts) declares the message schema, as the Vue SPA does. The module's `experimental.typedOptionsAndMessages` would generate the same types, but only while `nuxt dev` runs, so `nuxt typecheck` in a build or CI wouldn't see them. The shared components' keys are checked by the Vue SPA's key test.
  - **The module's defaults otherwise.** `dropMessageCompiler` isn't used, because that route serves the messages as source strings, and the browser has to compile them; without the compiler, `{min}` stayed unfilled and hydration mismatched. `experimental.preload` doesn't remove the request in 10.6 either, so it's off.
- **Real session, real states.** The session is known on the server, so there's no placeholder. A player without a saved bank account gets the real empty state, and a player with one gets its label. (The SSG wrapper can't know this at build time, so it renders a neutral state instead.)
- **Hydration as normal, then the handshake.** Host settings still arrive over `postMessage` in the browser. Ready fires once, when the hydrated default method has mounted **and** the host has answered. URL settings win over the host's, as everywhere.
- **Client-only SDKs still need care.** The card SDK touches `window` when it's imported, and SSR breaks on that in Nuxt too. The shared SDK file is stubbed for the server build ([`scripts/client-only-stubs.ts`](scripts/client-only-stubs.ts)). In a Nuxt-only codebase you'd use a `.client` file or `<ClientOnly>`.
- **`Server-Timing`.** A Nitro plugin ([`server/plugins/server-timing.ts`](server/plugins/server-timing.ts)) adds `render;dur=…` (the whole server time for the page) and `api;dur=…` (the wait for the API). The showcase and the measurement runner read it.
- **`build-report.json`** (at `/vue-ssr/build-report.json`) reports the build time and output size, and `pages: 0`: nothing is prerendered.

## What it costs

- **A server on every request**, with its latency, capacity, cold starts and monitoring. The static variants have none of this.
- **TTFB includes the API calls**, because the server waits for player and eligibility before it sends a byte. `Server-Timing` shows how much.
- **Hydration** downloads and runs the framework and the page's components before anything is interactive, and Ready still waits for the host.
- **The i18n library.** With `@nuxtjs/i18n`, the page loads 348 KB of JS instead of 252 KB with the old hand-rolled translator (+96 KB). LCP didn't move (1004 → 1012 ms), and Ready moved from 1951 to 2584 ms (+633 ms). That's the largest change of the six. The module costs 46 KB and 384 ms more than plain vue-i18n installed from a plugin with the messages in the payload: its runtime, plus the messages request the browser makes after the entry JS and before hydrating. Nitro serves the JS uncompressed here. Measured over 5 cold runs × 4 pages per run, so 20 loads per variant in each, 4× CPU, slow 4G ([details](../../docs/FINDINGS.md#what-the-i18n-libraries-cost)).
- **A framework migration.** This is a Nuxt app; the SPA had to be moved into it. The [SSG wrapper](../vue-ssg) leaves the SPA's source untouched.

## Run it

```bash
pnpm install
pnpm run build            # panda codegen + nuxt typecheck + nuxt build → .output/
pnpm start                # http://localhost:3001/vue-ssr/v1.2.0/deposit?locale=pl-PL
pnpm run dev              # nuxt dev on :3001
pnpm test                 # unit tests + tests against the built server
pnpm exec playwright install chromium   # once
pnpm run test:browser     # Vitest Browser Mode against the built server
```

The market comes from the host: open `http://pl.localhost:3001/vue-ssr/v1.2.0/deposit?locale=pl-PL`. `API_BASE=http://127.0.0.1:8080 pnpm start` sends the server-side calls to the edge's mock API. That's what the root `pnpm start` does, with this server on port 3001 behind the edge on 8080.

Inside the monorepo, use `pnpm -C projects/vue-ssr run build` and `pnpm -C projects/vue-ssr test`. Copied out of the repo, it still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - the server-side loader: page model from host and query, two parallel API calls, URL preselection, defaults for invalid combinations;
  - the view model's bank account states, and the request's text through its own vue-i18n instance;
  - the stub plugin.
- **Server** ([`test/server`](test/server)): requests to the built server, with the Host header. They check:
  - the form with live data is in the HTML;
  - concurrent requests for `pl-PL` and `el-GR` each render their own language, in the markup and in the payload;
  - the `Server-Timing` format;
  - the real empty state only for the player without an account;
  - URL settings are applied on the server;
  - invalid combinations get defaults;
  - the build report is served.
- **Browser mode** ([`test/browser`](test/browser)): the test page plays the host. It checks that:
  - Ready fires once after hydration and the handshake;
  - metrics arrive;
  - the browser makes no API calls, and one translations request: the module's messages route, for the page's locale only;
  - the translated text is still right after hydration, when a click renders a part of the form the server didn't;
  - hydration logs no warning (the test first proves it can hear the frame's console);
  - a slow host delays Ready but not LCP;
  - URL settings win over the host, and the host preselection applies otherwise.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## Versions

Nuxt 4.7.0, Vue 3.5.46, vue-i18n 11.4.23 (as in the SPA), `@nuxtjs/i18n` 10.6.0 (the newest release at least 30 days old; 10.8.0 is too new for the gate), with the same Panda CSS 1.12.3, Ark UI 5.40.1 and TypeScript 6.0.3 pins as [`vue-spa`](../vue-spa#styling-park-ui-for-vue). Panda runs through Nuxt's PostCSS config. Its `@/theme` imports were made relative, because Nuxt 4's root `tsconfig.json` only references the generated configs. `esbuild` 0.28.2 is a direct dev dependency: it gives Vite 8 the optional esbuild peer it supports (`^0.27 || ^0.28`), apart from Panda's esbuild 0.25. `vite` 8.3.8 is declared too, because `scripts/client-only-stubs.ts` imports its types. Under npm both arrived through hoisting; pnpm's strict `node_modules` needs them declared.

## How it compares

| | [`vue-spa`](../vue-spa) | [`vue-ssg`](../vue-ssg) | This Nuxt app |
|---|---|---|---|
| First HTML | Empty `#app` | The form, prerendered per market × locale × journey | The form with live data, per request |
| TTFB | A static file | A static file | Includes the server's API calls |
| LCP | ≈ Ready | At the first response | At the first response |
| Ready | After the whole chain | After the client upgrade | After hydration + handshake |
| The customer sees first | A blank frame, then a skeleton | The form, disabled until Ready | The form, unresponsive until hydrated |
| Measured, LCP / Ready ([committed run](../../docs/FINDINGS.md#the-committed-run)) | 772 / 744 ms | 216 / 792 ms | 324 / 994 ms |
| Infrastructure | A CDN | The same CDN | A server on every request |
| SPA source | — | Unchanged | Migrated to Nuxt |

The React equivalent is [`react-ssr`](../react-ssr) (Next.js). [`showcase`](../showcase) runs all six variants side by side.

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
