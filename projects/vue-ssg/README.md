# Add SSG to an existing Vue SPA with vite-ssg, no Nuxt

This project prerenders an existing Vue 3 + Vite + Pinia SPA into one static HTML page per market × locale × journey with **vite-ssg**. The SPA's source stays untouched: [`src/spa`](src/spa) is a byte-identical copy of [`vue-spa/src`](../vue-spa/src), and `scripts/check-sync.ts` enforces it. Everything else here is the wrapper.

**When to use this:** your content is predictable per market × locale × journey. You want the form on screen from the first HTML response (a better LCP) without migrating to Nuxt or adding a server.

## The idea in one picture

```
build time (Node)                          the browser
─────────────────                          ───────────
markets.json → 26 routes                   edge: host + /deposit + ?locale → /vue-ssg/ssg/pl/pl-PL/deposit/index.html
stand-ins fill the stores                  HTML arrives WITH the form            ← LCP
render each route → HTML + Pinia state     monitoring → restore Pinia → client upgrade
                                           (handshake, live calls, URL settings)
                                           mount: the live render replaces the DOM → Ready
```

Two configs, two builds, one `dist/`:

| Path | Config | Output |
|---|---|---|
| SPA (fallback) | [`vite.config.ts`](vite.config.ts), entry [`src/spa/main.ts`](src/spa/main.ts) | `dist/index-v1.2.0.html`, `dist/index.html`, `dist/assets/` |
| Prerender | [`vite.ssg.config.ts`](vite.ssg.config.ts), entry [`src/ssg/main.ts`](src/ssg/main.ts) | `dist/ssg/{market}/{locale}/{journey}/index-v1.2.0.html` + `index.html` (alias), `dist/ssg/assets/` |

`dist/build-report.json` records the page count, the build time, the dist size, and the JS size of each entry.

**The browser URL never changes.** Hosts load `/vue-ssg/v1.2.0/deposit?locale=pl-PL`, and the edge function ([`src/edge/cloudfront-function.js`](src/edge/cloudfront-function.js), a synced copy) rewrites that internally to the prerendered file. Unknown combinations are left untouched, so they get the SPA. `?entry=spa` forces the SPA for a known combination, which is how the showcase compares the two entries.

## Build time: making a browser app renderable on Node

Plain Vue has no `<ClientOnly>` for modules, and no `"use client"`. The wrapper adds four things of its own:

1. **Eager imports.** A build-time render doesn't wait for lazy chunks. [`eager-methods.ts`](src/ssg/eager-methods.ts) imports every method form, so the HTML has the form and not just the frame.
2. **Stubs for client-only SDKs.** The pretend card SDK touches `window` as soon as it's imported. [`client-only-stubs.ts`](scripts/client-only-stubs.ts) swaps it for a no-op in the **server build only**, and the browser keeps the real one.
3. **Honest optionality.** [`stand-ins.ts`](src/ssg/stand-ins.ts) fills each store phase with what the build can honestly know:
   - the context from the route;
   - translations;
   - full eligibility;
   - **no player**;
   - **no channel**;
   - no host start time.

   These stay `undefined` until the handshake, and `assertCompleteSettings` fails loudly if they're still missing after it.
4. **Side-effect guards.** Monitoring and metrics only start under `!import.meta.env.SSR`, so a prerender never counts as a visit.

**Translations are baked in.** Each page gets a new vue-i18n instance before it renders ([`src/ssg/main.ts`](src/ssg/main.ts)). It's built from the SPA's own translation file for the locale (`src/spa/translations`), precompiled and bundled into the prerender build, so there's no network call. The SPA's components call `useI18n()` exactly as they do in the SPA, so all 26 pages carry translated text and the right `<html lang>` before any JS runs.

**Default states, designed on purpose.** With no session at build time, a withdrawal page would render "no saved bank account" to every customer. Instead, the bank account section renders a neutral "checking your saved bank account" state (`data-state="unknown"`). A test checks every prerendered page for the empty-state copy.

**Visible is not usable, and the page says so.** Until Ready, the prerendered form has no listeners: a click does nothing, and a submit would send a plain `GET` that drops the page's settings. So the build render wraps the checkout in a disabled `<fieldset aria-busy="true">` ([`CheckoutPage`](src/ssg/CheckoutPage.vue)). Every control is inert, Park UI's own disabled styles show it, and assistive technology hears that the form is still loading. The live render draws the same fieldset, enabled, so nothing moves when it replaces the prerendered one (no layout shift). The SPA's own code is unchanged: only the wrapper's page does this. A dist test checks the fieldset on every page, and a browser test checks that a click and a submit do nothing before Ready and work after.

## In the browser: the client upgrade, then mount (no hydration)

**How vite-ssg 28 mounts on the client** (checked in its source):

- It uses `createApp`, not `createSSRApp`, unless you pass `hydration: true`.
- It awaits your setup callback, then `router.isReady()`, then `app.mount()`.
- Vue's DOM `mount` clears the container before rendering.

So the prerendered form stays on screen during the whole upgrade, and the first live render **replaces** it. That's simpler to reason about than hydration, at the cost of rendering again what's already on screen.

[`src/ssg/main.ts`](src/ssg/main.ts) → [`triggerClientUpgrade`](src/ssg/upgrade.ts) runs in this order:

1. **Error monitoring, first.** It starts at module load, with the one shared config.
2. **Restore Pinia** from `window.__INITIAL_STATE__`.
3. **Runtime context, re-derived from the URL**, not the restored build state.
4. **The real logger and host adapter.** Metrics start here.
5. **Settings handshake** with the host.
6. **Translations, player and eligibility**, one parallel group. The translations are the SPA's lazy chunk for the locale. With `?startup=serial` or `fixed`, the SPA's opt-in remote flags and config run first, exactly as in the SPA, so a scenario moves Ready in both entries and leaves the prerendered paint alone.
7. **Re-apply URL settings** (preselected method, theme, channel) over the host's settings and the restored defaults.
8. **Payments resolution**, then a new **vue-i18n** instance from the translations the upgrade loaded, then **mount**. Ready fires **once**, when the live default method mounts.

The upgrade loads the translations again on purpose, as the SPA's own small chunk, because the build-time copy isn't serialised into the page (Pinia holds only the context). They're the same file the build used, so the first live render draws the prerendered text and nothing jumps. A browser test compares the two.

The upgrade reuses the SPA's own steps (`handshakeStep`, `liveDataStep`, `initStoresStep`), so the wrapper changes their order and not their code.

### Handoff bugs this prevents, each with a test

| Bug | What goes wrong | Prevention | Test |
|---|---|---|---|
| Ignored settings | The upgrade keeps build-time defaults, so `?method=card&theme=dark` is lost | URL settings are applied over the host reply, then stores are rebuilt from them | `upgrade.test.ts`, `client-upgrade.test.ts` |
| Lost Ready | The restored state already says "resolved", so a loading → resolved trigger never fires | Ready is tied to the live mount, which happens once | `client-upgrade.test.ts` |
| Wrong environment | Monitoring configured inside the upgrade reports the build's environment | Monitoring starts first; the upgrade refuses to run without it | `upgrade.test.ts` |
| Over-sampled traces | Each entry measures with its own sampling | One `MONITORING_CONFIG`; a second start can't change it | `upgrade.test.ts` |

## What it costs (don't skip this)

- **Bytes.** The prerender entry carries every method's UI (eager imports) and vite-ssg's own client runtime: vue-router and `@unhead/vue`, which this app doesn't otherwise use. Compare `jsBytes.ssg` with `jsBytes.spa` (all of the SPA's JS, lazy chunks included) in `dist/build-report.json`. At the time of writing that's about 226 KB against 187 KB of raw JS. Most of the difference is the router and head manager, because the four method forms are small here. With heavy method SDKs, eager imports would cost much more.
- **The i18n library.** With vue-i18n and precompiled message chunks, the page loads 260 KB of JS instead of 221 KB with the old hand-rolled translator (+39 KB). LCP didn't move (980 → 984 ms), and Ready moved from 1996 to 2184 ms (+188 ms). Bundling the translations took back 11 KB and 77 ms of the first version, which fetched JSON and compiled it in the browser. Measured over 5 cold runs × 4 pages per run, so 20 loads per variant in each, 4× CPU, slow 4G, with the JS served uncompressed from the local edge ([details](../../docs/FINDINGS.md#what-the-i18n-libraries-cost)).
- **Visible isn't usable.** LCP moves to the first response, but **Ready doesn't move**: the same handshake and live calls gate it. The browser test asserts the gap.
- **A double render.** No hydration means the client renders what's already on screen once more.
- **Build time and pages.** Every market × locale × journey is a file, and adding a market adds pages to every build.
- **Two worlds to keep consistent.** The stand-ins, stubs and upgrade order are code you own and test.

## Add SSG to your own Vue SPA, step by step

The order matters: measure first, change the build second, the browser third, and measure again. Each step names the file here that does it, so you can copy the pattern rather than the code.

1. **Check that it fits.** List what the first screen needs and sort it into two piles: what you can know at build time for a page (market, locale, journey, translations, the methods a market offers) and what only the session knows (the customer, their saved details, live eligibility). If most of the first screen is in the first pile, SSG will move LCP. If it isn't, it won't, and SSR or a smaller SPA is the better spend.
2. **Measure the SPA as it is.** Mark the start-up chain with `performance.mark('prerender-pay:{stage}')` (see [`src/spa/startup/chain.ts`](src/spa/startup/chain.ts)) and report LCP and Ready the same way in every entry ([`src/spa/contract/metrics.ts`](src/spa/contract/metrics.ts)). You'll compare against this baseline, so record it under the conditions your customers have: a far origin, a slow CPU.
3. **Add a second entry, and leave the SPA alone.** A separate config ([`vite.ssg.config.ts`](vite.ssg.config.ts)) and entry ([`src/ssg/main.ts`](src/ssg/main.ts)) wrap the SPA's `src/` without editing it. `includedRoutes` lists one route per page you want as a file. Here they come from `markets.json`, so a new market is a new set of pages.
4. **Make the imports renderable on Node.** Import eagerly whatever must be in the HTML ([`eager-methods.ts`](src/ssg/eager-methods.ts)), because a build-time render doesn't wait for lazy chunks. Swap any SDK that touches `window` at import time for a no-op in the server build only ([`client-only-stubs.ts`](scripts/client-only-stubs.ts)).
5. **Fill the stores honestly.** Give the build what it can know and nothing more ([`stand-ins.ts`](src/ssg/stand-ins.ts)). Leave session data `undefined`, and design the states the page shows without it. A withdrawal page must never say "no saved bank account" to every customer. Guard side effects (monitoring, metrics, analytics) with `!import.meta.env.SSR`, so the build never counts as a visit.
6. **Bake in the translations.** A new vue-i18n instance per page, from the SPA's own locale file, before it renders. Set `<html lang>` per page (`onPageRendered`).
7. **Write the client upgrade.** In the browser, before anything mounts ([`upgrade.ts`](src/ssg/upgrade.ts)): monitoring first, restore the state, re-derive the context from the URL, the handshake, the live calls, the URL settings re-applied over the host's, then mount. Fire Ready once, from the live mount. Reuse the SPA's own steps; change their order, not their code.
8. **Serve the files without changing the URL.** At the edge, rewrite a known host + path + locale to its prerendered file, and send everything else to the SPA ([`src/edge/cloudfront-function.js`](src/edge/cloudfront-function.js)). The SPA stays deployed next to the pages, as the fallback.
9. **Test the handoff bugs.** The four in the table above are the ones a client upgrade invites. Write a test for each before you ship.
10. **Measure again, with the same settings, and compare.** Expect LCP to move to about the first response, and Ready to stay where it was. If Ready got worse, look at the start-up chain: the wrapper's extra JavaScript and the upgrade are the usual suspects.

**To measure your own app with this repo's tooling**, the contract is small: the `prerender-pay:{stage}` marks, and the collector in [`src/spa/contract/metrics.ts`](src/spa/contract/metrics.ts), whose `markReady()` you call when the form is usable. It posts the numbers to the host, or leaves them in `window.__prerenderPayMessages` when there's none. Then:
- put your build behind the [edge](../edge): a static target in `edge.config.json`, and its prefix in the edge function's `SPA_PREFIXES`, or in `SSG_PREFIXES` if the build has prerendered pages;
- answer the URL shape `measure` loads, `{market}.localhost:8080/{prefix}/v1.2.0/{journey}?locale=…`;
- add the prefix to `VARIANT_IDS` in [`measure-report.ts`](../showcase/scripts/measure-report.ts).

`pnpm run measure --variants your-app` and `pnpm run compare` then work on it as on the six here.

## Run it

```bash
pnpm install
pnpm run build          # SPA (vite build) + prerender (vite-ssg build)
pnpm run preview        # dist/ + mock API + the edge function, on :4174
pnpm test               # unit tests + checks on the prerendered dist/
pnpm exec playwright install chromium   # once
pnpm run test:browser   # Vitest Browser Mode against the built dist/
pnpm run dev            # the prerender entry in dev (client-only, no prerender)
pnpm run dev:spa        # the SPA entry in dev
```

Open `http://pl.localhost:4174/vue-ssg/v1.2.0/deposit?locale=pl-PL`.

- Add `&method=card&theme=dark` to see URL settings win after the upgrade.
- Use `locale=pt-BR` on `pl.localhost` to get the SPA fallback.
- `PREVIEW_LATENCY_MS=300 pnpm run preview` slows down the API, so the prerendered form visibly waits before it becomes usable.

Inside the monorepo, run `pnpm -C projects/vue-ssg run build` or `pnpm -C projects/vue-ssg test`, and `pnpm start` at the root. Copied out of the repo, the project still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

**On GitHub Pages.** The root's `pnpm run pages:build` also builds it for the static demo: under the site's path (`SITE_BASE`, which its Vite config reads), with the mock API as JSON files that the API client finds through `<meta name="prerender-pay:api">`. With neither, nothing changes ([how](../../README.md#the-static-demo-on-github-pages)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - the routes come from `markets.json`;
  - the stand-ins hold no player and no channel, with full eligibility;
  - the stub plugin applies to the server build only;
  - the upgrade's order and rules, covering the four handoff bugs and honest optionality.
- **Dist** ([`test/dist`](test/dist)), on the built files. For every page, checks that:
  - the form is in the HTML before JS runs;
  - `lang` is set;
  - every visible string is the locale's own text, with no raw key and no unfilled placeholder;
  - assets come from the prerender prefix;
  - the state holds stand-ins only;
  - **no withdrawal page contains the empty-state copy**.

  Through the edge function, it checks that a known combination gets its page, and that unknown combinations and `?entry=spa` get the SPA.
- **Browser mode** ([`test/browser`](test/browser)): the test page plays the host, and a Playwright command reads the cross-origin frame. It checks that:
  - the prerendered form is on screen while the host is slow;
  - the live render replaces it, and draws the same text as the prerendered HTML (`pl-PL`, `el-GR`, `en-GR`);
  - LCP comes before Ready;
  - Ready fires once;
  - URL settings win;
  - no method chunk is requested;
  - an unknown combination falls back to the SPA.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## Versions

vite-ssg 28.3.0, vue-router 5.5.1 (a vite-ssg peer dependency), vue-i18n 11.4.23 and @intlify/unplugin-vue-i18n 11.2.8 (as in the SPA), plus the same pins as [`vue-spa`](../vue-spa#styling-park-ui-for-vue). That page explains the Panda 1.12.3 and TypeScript 6.0.3 pins. Critical-CSS inlining (beasties) is off, so every variant ships the same CSS.

## How it compares

| | [`vue-spa`](../vue-spa) | This wrapper | [`vue-ssr`](../vue-ssr) (Nuxt) |
|---|---|---|---|
| First HTML | Empty `#app` | The form, per market × locale × journey | The form, per request |
| LCP | ≈ Ready | At the first response | At the first response |
| Ready | After the whole chain | ≈ SPA: the same live calls gate it | After hydration + handshake |
| The customer sees first | A blank frame, then a skeleton | The form, disabled until Ready | The form, unresponsive until hydrated |
| Measured, LCP / Ready ([committed run](../../docs/FINDINGS.md#the-committed-run)) | 772 / 744 ms | 216 / 792 ms | 324 / 994 ms |
| Infrastructure | A CDN | The same CDN, 26 more pages | A server on every request |
| Source changes to the SPA | — | None (`src/spa` is byte-identical) | A migration to Nuxt |

The React equivalent is [`react-ssg`](../react-ssg). [`edge`](../edge) explains the CloudFront Function rewrite. [`showcase`](../showcase) runs all six variants side by side.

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
