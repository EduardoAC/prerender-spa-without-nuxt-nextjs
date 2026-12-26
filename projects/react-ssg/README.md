# Prerender an existing React SPA without Next.js: a 69-line SSG script

This project prerenders an existing React 19 + Vite SPA into one static HTML page per market × locale × journey. It uses no framework, just [`scripts/prerender.ts`](scripts/prerender.ts): a Vite client build, a Vite SSR build, and `renderToString` per page. The SPA's source stays untouched: [`src/spa`](src/spa) is a byte-identical copy of [`react-spa/src`](../react-spa/src), and `scripts/check-sync.ts` enforces it.

**When to use this:** your content is predictable per market × locale × journey. You want the form on screen from the first HTML response (a better LCP) without migrating to Next.js or adding a server.

## The idea in one picture

```
build time (node scripts/prerender.ts)       the browser
───────────────────────────────────────       ───────────
1. vite build (client entry)                  edge: host + /deposit + ?locale → /react-ssg/ssg/pl/pl-PL/deposit/index.html
2. vite build --ssr (server entry)            HTML arrives WITH the form            ← LCP
3. per page: stand-ins → renderToString       monitoring → restore state → client upgrade
   → index.html + serialised state            (handshake, live calls, URL settings)
4. version pages, build report                createRoot: the live render replaces the DOM → Ready
```

| Path | Config | Output |
|---|---|---|
| SPA (fallback) | [`vite.config.ts`](vite.config.ts), entry [`src/spa/main.tsx`](src/spa/main.tsx) | `dist/index-v1.2.0.html`, `dist/index.html`, `dist/assets/` |
| Prerender | [`vite.ssg.config.ts`](vite.ssg.config.ts), entries [`src/ssg/entry-client.tsx`](src/ssg/entry-client.tsx) and [`src/ssg/entry-server.tsx`](src/ssg/entry-server.tsx) | `dist/ssg/{market}/{locale}/{journey}/index-v1.2.0.html` + `index.html`, `dist/ssg/assets/` |

The browser URL never changes. The edge function ([`src/edge/cloudfront-function.js`](src/edge/cloudfront-function.js), a synced copy) rewrites `/react-ssg/v1.2.0/deposit?locale=pl-PL` to the prerendered file. Unknown combinations, and `?entry=spa`, get the SPA.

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

**Visible is not usable, and the page says so.** Until Ready, the prerendered form has no listeners: a click does nothing, and a submit would send a plain `GET` that drops the page's settings. So the build render wraps the checkout in a disabled `<fieldset aria-busy="true">` ([`CheckoutPage`](src/ssg/CheckoutPage.tsx)). Every control is inert, Park UI's own disabled styles show it, and assistive technology hears that the form is still loading. The live render draws the same fieldset, enabled, so nothing moves when it replaces the prerendered one (no layout shift). The SPA's own code is unchanged: only the wrapper's page does this. A dist test checks the fieldset on every page, and a browser test checks that a click and a submit do nothing before Ready and work after.

## In the browser: the client upgrade, then `createRoot` (no hydration)

[`entry-client.tsx`](src/ssg/entry-client.tsx) runs in this order:

1. Error monitoring, first, with the one shared config.
2. Restore the state from `window.__INITIAL_STATE__`.
3. [`triggerClientUpgrade`](src/ssg/upgrade.ts): context from the URL → real logger and adapter → handshake → live data → URL settings re-applied → payments resolution. With `?startup=serial` or `fixed`, the SPA's opt-in remote flags and config run before the live data, exactly as in the SPA, so a scenario moves Ready in both entries and leaves the prerendered paint alone.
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

## Add SSG to your own React SPA, step by step

The order matters: measure first, change the build second, the browser third, and measure again. Each step names the file here that does it, so you can copy the pattern rather than the code.

1. **Check that it fits.** List what the first screen needs and sort it into two piles: what you can know at build time for a page (market, locale, journey, translations, the methods a market offers) and what only the session knows (the customer, their saved details, live eligibility). If most of the first screen is in the first pile, SSG will move LCP. If it isn't, it won't, and SSR or a smaller SPA is the better spend.
2. **Measure the SPA as it is.** Mark the start-up chain with `performance.mark('prerender-pay:{stage}')` (see [`src/spa/startup/chain.ts`](src/spa/startup/chain.ts)) and report LCP and Ready the same way in every entry ([`src/spa/contract/metrics.ts`](src/spa/contract/metrics.ts)). You'll compare against this baseline, so record it under the conditions your customers have: a far origin, a slow CPU.
3. **Add a prerender script, and leave the SPA alone.** [`scripts/prerender.ts`](scripts/prerender.ts) runs a Vite client build and a Vite SSR build of a second pair of entries ([`entry-client.tsx`](src/ssg/entry-client.tsx), [`entry-server.tsx`](src/ssg/entry-server.tsx), config [`vite.ssg.config.ts`](vite.ssg.config.ts)), then `renderToString` once per page. The pages come from `markets.json`, so a new market is a new set of pages. Keep the script small: it's the framework you chose not to adopt.
4. **Make the imports renderable on Node.** Import eagerly whatever must be in the HTML ([`eager-methods.ts`](src/ssg/eager-methods.ts)), because `renderToString` renders a `Suspense` fallback, not a lazy chunk. Swap any SDK that touches `window` at import time for a no-op in the server build only ([`client-only-stubs.ts`](scripts/client-only-stubs.ts)).
5. **Fill the state honestly.** Give the build what it can know and nothing more ([`stand-ins.ts`](src/ssg/stand-ins.ts)). Leave session data `undefined`, and design the states the page shows without it. A withdrawal page must never say "no saved bank account" to every customer. Keep side effects (monitoring, metrics, analytics) in the client entry: `renderToString` runs no effects, but module-level code still runs.
6. **Bake in the translations.** A new i18next instance per page, from the SPA's own locale file, rendered inside `<I18nextProvider>`. Never share an instance between pages rendered in the same loop. Set `<html lang>` per page.
7. **Write the client upgrade.** In the browser, before `createRoot` ([`upgrade.ts`](src/ssg/upgrade.ts)): monitoring first, restore the state, re-derive the context from the URL, the handshake, the live calls, the URL settings re-applied over the host's, then render. Fire Ready once, from the live mount. Reuse the SPA's own steps; change their order, not their code. `createRoot` replaces the prerendered DOM; `hydrateRoot` would mismatch, because the stand-ins aren't the live data.
8. **Serve the files without changing the URL.** At the edge, rewrite a known host + path + locale to its prerendered file, and send everything else to the SPA ([`src/edge/cloudfront-function.js`](src/edge/cloudfront-function.js)). The SPA stays deployed next to the pages, as the fallback.
9. **Test the handoff bugs.** The four in the table above are the ones a client upgrade invites. Write a test for each before you ship.
10. **Measure again, with the same settings, and compare.** Expect LCP to move to about the first response, and Ready to stay where it was. If Ready got worse, look at the start-up chain: the prerender entry's eager JavaScript and the upgrade are the usual suspects.

**To measure your own app with this repo's tooling**, follow [the same steps as for the Vue wrapper](../vue-ssg#add-ssg-to-your-own-vue-spa-step-by-step): the `prerender-pay:{stage}` marks and the collector, your build behind the [edge](../edge), and its prefix in `VARIANT_IDS`. Then `pnpm run measure --variants your-app` and `pnpm run compare` work on it as on the six here.

## Run it

```bash
pnpm install
pnpm run build          # tsc + SPA (vite build) + prerender (node scripts/prerender.ts)
pnpm run preview        # dist/ + mock API + the edge function, on :4173
pnpm test               # unit tests + checks on the prerendered dist/
pnpm exec playwright install chromium   # once
pnpm run test:browser   # Vitest Browser Mode against the built dist/
```

Open `http://pl.localhost:4173/react-ssg/v1.2.0/deposit?locale=pl-PL`, and add `&method=card&theme=dark` to see URL settings win. `PREVIEW_LATENCY_MS=300 pnpm run preview` makes the wait before Ready visible.

Inside the monorepo, use `pnpm -C projects/react-ssg run build` and `pnpm -C projects/react-ssg test`. Copied out of the repo, it still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

**On GitHub Pages.** The root's `pnpm run pages:build` also builds it for the static demo: under the site's path (`SITE_BASE`, which its Vite config reads), with the mock API as JSON files that the API client finds through `<meta name="prerender-pay:api">`. With neither, nothing changes ([how](../../README.md#the-static-demo-on-github-pages)).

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
| The customer sees first | A blank frame, then a skeleton | The form, disabled until Ready | The form, unresponsive until hydrated |
| Measured, LCP / Ready ([committed run](../../docs/FINDINGS.md#the-committed-run)) | 1016 / 987 ms | 220 / 949 ms | 532 / 1390 ms |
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
