# Prerender an existing React SPA without Next.js: a 69-line SSG script

This project prerenders an existing React 19 + Vite SPA into one static HTML page per market × locale × journey. It uses no framework, just [`scripts/prerender.ts`](scripts/prerender.ts): a Vite client build, a Vite SSR build, and `renderToString` per page. The SPA's source stays untouched: [`src/spa`](src/spa) is a byte-identical copy of [`react-spa/src`](../react-spa/src), and `scripts/check-sync.ts` enforces it.

**When to use this:** your content is predictable per market × locale × journey. You want the form on screen from the first HTML response (a better LCP) without migrating to Next.js or adding a server.

## The idea in one picture

```
build time (node scripts/prerender.ts)       the browser
───────────────────────────────────────       ───────────
1. vite build (client entry)                  edge: host + ?locale&page → /react-ssg/ssg/pl/pl-PL/deposit/index-v1.2.0.html
2. vite build --ssr (server entry)            HTML arrives WITH the form            ← LCP
3. per page: stand-ins → renderToString       monitoring → restore state → client upgrade
   → index.html + serialised state            (handshake, live calls, URL settings)
4. version pages, build report                createRoot: the live render replaces the DOM → Ready
```

| Path | Config | Output |
|---|---|---|
| SPA (fallback) | [`vite.config.ts`](vite.config.ts), entry [`src/spa/main.tsx`](src/spa/main.tsx) | `dist/index-v1.2.0.html`, `dist/index.html`, `dist/assets/` |
| Prerender | [`vite.ssg.config.ts`](vite.ssg.config.ts), entries [`src/ssg/entry-client.tsx`](src/ssg/entry-client.tsx) and [`src/ssg/entry-server.tsx`](src/ssg/entry-server.tsx) | `dist/ssg/{market}/{locale}/{journey}/index-v1.2.0.html` + `index.html`, `dist/ssg/assets/` |

The browser URL never changes. The edge function ([`src/edge/cloudfront-function.js`](src/edge/cloudfront-function.js), a synced copy) rewrites `/react-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit` to the prerendered file. Unknown combinations, and `?entry=spa`, get the SPA.

## Build time: making a browser app renderable on Node

React SPAs have no `"use client"` boundary outside Next.js, so the wrapper adds the same four things as the [Vue wrapper](../vue-ssg#build-time-making-a-browser-app-renderable-on-node):

1. **Eager imports.** `renderToString` renders a `Suspense` fallback, not a lazy chunk. [`eager-methods.ts`](src/ssg/eager-methods.ts) imports every method form.
2. **Stubs for client-only SDKs.** The pretend card SDK touches `window` as soon as it's imported. [`client-only-stubs.ts`](scripts/client-only-stubs.ts) swaps it for a no-op in the server build only.
3. **Honest optionality.** [`stand-ins.ts`](src/ssg/stand-ins.ts) fills the state with what the build can know:
   - the context from the route;
   - translations;
   - full eligibility;
   - **no player**;
   - **no channel**.

   `assertCompleteSettings` fails loudly if the channel is still missing after the handshake.
4. **Side-effect guards.** Monitoring and metrics live in the client entry only, and `renderToString` runs no effects, so the card SDK isn't mounted and Ready isn't reported at build time.

**Translations are baked in.** [`entry-server.tsx`](src/ssg/entry-server.tsx) makes a new i18next instance for each page from the SPA's own translation file for the locale (`src/spa/translations`, bundled into the server build, no network) and renders inside `<I18nextProvider>`. The SPA's components call `useTranslation()` exactly as they do in the SPA, so all 26 pages carry translated text and the right `<html lang>` before any JS runs. Pages rendered one after another in the same loop never share an instance, and a unit test alternates locales to prove it.

**Default states, designed on purpose.** Withdrawal pages render "checking your saved bank account" (`data-state="unknown"`), never "no saved bank account". A test checks every prerendered page for this.

## In the browser: the client upgrade, then `createRoot` (no hydration)

[`entry-client.tsx`](src/ssg/entry-client.tsx) runs in this order:

1. Error monitoring, first, with the one shared config.
2. Restore the state from `window.__INITIAL_STATE__`.
3. [`triggerClientUpgrade`](src/ssg/upgrade.ts): context from the URL → real logger and adapter → handshake → live data → URL settings re-applied → payments resolution.
4. A new i18next instance from the translations the upgrade loaded, then `createRoot(...).render()` inside `<I18nextProvider>`.

The upgrade loads the translations again on purpose, as the SPA's own small lazy chunk, in the same parallel group as player and eligibility. They're the same file the build used, so the first live render draws the prerendered text. A browser test compares the two.

`createRoot` (not `hydrateRoot`) clears the container on its first commit, so the live render **replaces** the prerendered DOM, which stays on screen until then. This keeps parity with the Vue wrapper, and it means hydration mismatches can't happen. The cost is rendering again what's already on screen.

The upgrade reuses the SPA's own steps (`handshakeStep`, `liveDataStep`, `initStoresStep`) in a different order.

### Handoff bugs this prevents, each with a test

| Bug | Prevention | Test |
|---|---|---|
| Ignored settings: `?method=card&theme=dark` is lost after the upgrade | URL settings are applied over the host reply, and the state is rebuilt from them | `upgrade.test.ts`, `client-upgrade.test.ts` |
| Lost Ready: the restored state already says "resolved" | Ready is tied to the live mount, which happens once | `client-upgrade.test.ts` |
| Wrong environment: monitoring reports the build's environment | Monitoring starts first; the upgrade refuses to run without it | `upgrade.test.ts` |
| Over-sampled traces: each entry samples differently | One `MONITORING_CONFIG`; a second start can't change it | `upgrade.test.ts` |

## What it costs

- **The i18n library.** With i18next and react-i18next, the page loads 401 KB of JS instead of 342 KB with the old hand-rolled translator (+59 KB). LCP didn't move (1000 → 1004 ms), and Ready moved from 2601 to 2888 ms (+287 ms). Bundling the translations as a lazy chunk changed almost nothing (+4 KB, no change in Ready). Measured over 5 cold runs × 4 pages per run, so 20 loads per variant in each, 4× CPU, slow 4G, with the JS served uncompressed from the local edge ([details](../../docs/FINDINGS.md#what-the-i18n-libraries-cost)).
- **Bytes.** Here, the prerender entry (all four method forms, eagerly) weighs about the same as the SPA's JavaScript, because the forms are small. Compare `jsBytes` in `dist/build-report.json`. With heavy method SDKs, eager imports would cost much more.
- **Visible isn't usable.** LCP moves to the first response, but Ready waits for the same handshake and live calls.
- **A double render.** There's no hydration, so the client renders the page again.
- **Build time and pages.** Every market × locale × journey is a file.
- **You own the mechanism.** The 69-line script, the stand-ins, the stubs and the upgrade order are code you maintain and test. That's the price of not adopting a framework, and the reason it's kept small.

`?hydrate=1` with `hydrateRoot` is a stretch goal in the plan and isn't implemented: hydrating stand-in markup with live data would mismatch by design.

## Run it

```bash
pnpm install
pnpm run build          # tsc + SPA (vite build) + prerender (node scripts/prerender.ts)
pnpm run preview        # dist/ + mock API + the edge function, on :4173
pnpm test               # unit tests + checks on the prerendered dist/
pnpm exec playwright install chromium   # once
pnpm run test:browser   # Vitest Browser Mode against the built dist/
```

Open `http://pl.localhost:4173/react-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit`, and add `&method=card&theme=dark` to see URL settings win. `PREVIEW_LATENCY_MS=300 pnpm run preview` makes the wait before Ready visible.

Inside the monorepo, use `pnpm -C projects/react-ssg run build` and `pnpm -C projects/react-ssg test`. Copied out of the repo, it still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` without its `packages` list, so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - the routes;
  - the stand-ins, and server renders in alternating locales that never mix text;
  - the server render (the form, no SDK, no effects);
  - the stub plugin;
  - the upgrade's order and its rules for the four handoff bugs.
- **Dist** ([`test/dist`](test/dist)), on the built files. For every page, checks that:
  - the form is in the HTML;
  - `lang` is set;
  - every visible string is the locale's own text, with no raw key and no unfilled placeholder;
  - assets come from the prefix;
  - the state holds stand-ins only;
  - no withdrawal page contains the empty-state copy;
  - the prerender build has no lazy method chunks;
  - the edge function resolves known and unknown combinations correctly.
- **Browser mode** ([`test/browser`](test/browser)) checks that:
  - the prerendered form is visible while the host is slow;
  - `createRoot` replaces it, and draws the same text as the prerendered HTML (`pl-PL`, `el-GR`, `en-GR`);
  - LCP comes before Ready;
  - Ready fires once;
  - URL settings win;
  - no method chunk is requested;
  - the SPA is the fallback.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## How it compares

| | [`react-spa`](../react-spa) | This wrapper | [`react-ssr`](../react-ssr) (Next.js) |
|---|---|---|---|
| First HTML | Empty `#root` | The form, per market × locale × journey | The form, per request |
| LCP | ≈ Ready | At the first response | At the first response |
| Ready | After the whole chain | ≈ SPA: the same live calls gate it | After hydration + handshake |
| Infrastructure | A CDN | The same CDN, 26 more pages | A server on every request |
| Source changes to the SPA | — | None (`src/spa` is byte-identical) | A migration to Next.js |

The Vue equivalent is [`vue-ssg`](../vue-ssg) (vite-ssg). [`showcase`](../showcase) runs all six variants side by side.

<!-- links:further-reading -->
## Further reading

- [Read the full write-up on eduardoac.dev](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The conference talk behind this demo](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Improving Vue SPA performance with hybrid static site generation](https://eduardoac.dev/speaker/improving-vue-spa-performance-with-hybrid-static-site-generation?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The initialisation trap in TypeScript](https://eduardoac.dev/blog/the-initialisation-trap-in-typescript?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:further-reading -->

<!-- links:author -->
## About the author

Created by [Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs). More talks, articles and the full write-up at [eduardoac.dev](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).
<!-- /links:author -->
