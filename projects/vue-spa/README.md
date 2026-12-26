# Vue 3 SPA checkout with runtime market resolution: the baseline before adding SSG

A Vue 3 + Vite + Pinia single-page app (SPA) that decides everything at runtime: the market from the hostname, the locale from the query string, the journey from the path, and the payment methods from an eligibility API. It runs an explicit, measurable start-up chain.

**When to use this:** it's the "before" picture. Use it to see what a client-rendered SPA serialises at start-up, and as the unchanged app that [`vue-ssg`](../vue-ssg) wraps with static site generation, without Nuxt.

## What it demonstrates

**One build for every market.** The HTML is an empty `#app`, so nothing from the checkout can paint until a **serial start-up chain** has finished. The stages that fetch (the entry script, the live calls, the method chunk) each wait for a round trip, and a high-latency market pays each of them again. The handshake, the state and the payments resolution run on the device and cost no network.

| # | Stage | Where |
|---|---|---|
| 1 | **HTML:** an empty `#app`. The frame is blank. | [`index.html`](index.html) |
| 2 | **Bootstrap:** entry JS and CSS, error monitoring first, the runtime context from the URL (market from the host, journey from the path, locale and theme from the query), then the **skeleton** is painted. | [`src/main.ts`](src/main.ts), [`src/startup/runtime-context.ts`](src/startup/runtime-context.ts) |
| 3 | **Settings handshake** with the host over `postMessage`. Sequential: nothing after it starts until the host replies (10 s timeout). | [`handshakeStep`](src/startup/chain.ts) |
| 4 | **One parallel group** (`Promise.all`): player, eligibility for the journey, and the locale's translations chunk. Flags are static, but still an explicit step. | [`liveDataStep`](src/startup/chain.ts) |
| 5 | A new **vue-i18n** instance from the translations is installed on the app. Then **init the stores**, then **payments resolution** (flags × eligibility), then the checkout renders **hidden** under the skeleton. | [`i18nStep`, `initStoresStep`](src/startup/chain.ts), [`src/payments/resolve.ts`](src/payments/resolve.ts), [`src/App.vue`](src/App.vue) |
| 6 | **Each enabled method is its own async chunk** (`defineAsyncComponent`), requested only now: one more round trip. | [`src/methods/lazy.ts`](src/methods/lazy.ts) |
| 7 | **Ready** when the default method mounts: the skeleton goes, and the form is visible and usable in the same frame. | [`src/App.vue`](src/App.vue) |

Each stage leaves a `performance.mark('prerender-pay:…')`, so the DevTools Performance panel shows the chain directly.

**What to look for** (directional, never tuned):

- **TTFB is low:** the HTML is a static file from the CDN.
- **FCP is the skeleton.**
- **LCP ≈ Ready:** the form appears already usable, because it's revealed at Ready.
- **Method chunks are requested only after the live calls.** The browser test asserts this order.
- **Under the high-latency profile, the stages that wait on the network get longer.** Latency isn't the root cause; it's a tax on each call the chain awaits, so the more awaited calls in a row, the more a far market pays. The opt-in scenarios below measure it.

### Opt-in start-up scenarios: the chain before and after shortening it

The default chain is already short: local flags, no remote config, one parallel group. To see what a longer chain costs, and what shortening it moves, add `?startup=` to the page URL (or pick **Start-up chain** in the [showcase](../showcase)). Same build, same features, same data ([`contract/startup.ts`](src/contract/startup.ts), [`remoteSetupStep`](src/startup/chain.ts)):

| `?startup=` | After the handshake | What it shows |
|---|---|---|
| *(none)* | the parallel group | The chain as shipped |
| `serial` | **await** remote flags (`/api/flags`), then **await** remote config (`/api/{market}/config`), then the parallel group | Each awaited call pays a round trip to the origin plus its server's wait (120 ms for flags, 20 ms for config, assumed and applied by the edge), one after the other |
| `fixed` | local flags at once, the remote flags refreshed in the background, and the config request **inside** the parallel group | The same calls, shortened: two fixes, each moving Ready only |

In `fixed`, the late flags answer is never applied to a form the customer may be filling in, and the session calls still wait for the handshake, because the session comes from the host's settings. The stage marks `flags:start`, `flags:end`, `config:start`, `config:end` and `flags:refreshed` show each step. Browser tests check the request order of both scenarios.

### Store phases, typed honestly

State is split into the three phases the prerender handoff needs later:

- **foundations:** runtime context (the translations live in the vue-i18n instance, not in the store);
- **configuration:** host settings and start time;
- **session:** player and eligibility.

Each phase is `null` until the lifecycle really produces it, and carries a `source` of `stand-in` or `live`. The UI is presentational ([`src/components/checkout`](src/components/checkout)) and handles "no session yet" on purpose:

- a neutral player placeholder;
- "checking your saved bank account", never "no saved bank account".

The SPA itself never shows these states, but the prerendered page does.

### Translations with vue-i18n

The copy lives in [`src/translations/{locale}.json`](src/translations), one file per locale. It's part of the app's source, like its components: synced from the repo's `contract/` and checked by `scripts/check-i18n.ts` at the root (the same keys and placeholders in every locale, and nothing vue-i18n would read as syntax).

- **Precompiled at build time.** [`@intlify/unplugin-vue-i18n`](vite.config.ts) turns each JSON file into compact message code, so the app ships vue-i18n's runtime build without the message compiler (`dropMessageCompiler`, `runtimeOnly`). That's what vue-i18n recommends for production.
- **One lazy chunk per locale.** [`loadTranslations(locale)`](src/i18n.ts) is an `import.meta.glob` with dynamic imports, so Vite emits `assets/{locale}-{hash}.js` per locale, and the page loads only its own. The chunk is requested inside the step 4 `Promise.all`, next to player and eligibility, so the waterfall still shows it. Its name is hashed, so it's cached like any other asset. An unknown locale throws, and takes the start-up error path.
- **[`createI18nFor(locale, messages)`](src/i18n.ts)** makes a new vue-i18n instance (Composition API, `legacy: false`) for the resolved locale only. There's no language detection and no fallback locale: the page model already chose the locale from `markets.json`.
- **It's installed after the skeleton has mounted and before the hidden render** (`i18nStep`). That works because `useI18n()` finds the instance through the app's `provide`, and every component that calls it is created later, under the hidden checkout. The skeleton has no translated copy, so customers never see a raw key. A failed chunk load takes the start-up error path.
- **Typed keys.** [`src/i18n.ts`](src/i18n.ts) declares the reference locale's file as vue-i18n's message schema (`DefineLocaleMessage`), the documented setup. It types the messages and gives `t()` key completion. vue-i18n's `t()` still accepts any string, so a typo compiles. [`test/unit/translation-keys.test.ts`](test/unit/translation-keys.test.ts) catches it instead: every key a component passes to `t()` must exist, and a key built from a template literal must have keys under its prefix.
- **Text only.** Money stays on `Intl.NumberFormat` ([`src/services/money.ts`](src/services/money.ts)).
- **Build flags** in [`vite.config.ts`](vite.config.ts) drop the legacy API, the `<i18n-t>` component, the message compiler and production devtools.
- **The i18n library.** With vue-i18n and precompiled message chunks, the page loads 218 KB of JS instead of 181 KB with the old hand-rolled translator (+37 KB). Ready moved from 1948 to 2127 ms (+179 ms), and so did LCP, because the form is revealed at Ready. Bundling the translations took back 13 KB and 80 ms of the first version, which fetched JSON and compiled it in the browser. Measured over 5 cold runs × 4 pages per run, so 20 loads per variant in each, 4× CPU, slow 4G, with the JS served uncompressed from the local edge ([details](../../docs/FINDINGS.md#what-the-i18n-libraries-cost)).

### A client-only SDK on purpose

[`src/sdk/card-sdk.ts`](src/sdk/card-sdk.ts) is a pretend card SDK that touches `window` as soon as it's imported, like many real ones. That's harmless in an SPA, and it breaks a build-time render. The SSG wrapper swaps it for a stub.

## Run it

```bash
pnpm install
pnpm run dev            # http://localhost:5173/vue-spa/deposit?locale=pl-PL (mock API included)
pnpm run build          # dist/index-v1.2.0.html + dist/index.html (alias) + dist/build-report.json
pnpm run preview        # serves dist/ and the mock API on :4173
pnpm test               # unit tests (Vitest)
pnpm exec playwright install chromium   # once
pnpm run test:browser   # Vitest Browser Mode against the built dist/
```

Open `http://pl.localhost:4173/vue-spa/v1.2.0/deposit?locale=pl-PL`. The market comes from the host: try `br.`, `ro.` or `gr.localhost` with a matching locale. URL settings: `&method=card`, `&channel=ios`, `&theme=dark`. `PREVIEW_LATENCY_MS=100 pnpm run preview` adds latency to the API.

Inside the monorepo: `pnpm -C projects/vue-spa run build`, `pnpm -C projects/vue-spa test`. `pnpm start` at the root runs it with the other variants behind the edge server, and in the showcase. Copied anywhere else, it still installs, builds and tests on its own (`scripts/check-standalone.ts` proves it). Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

**On GitHub Pages.** The root's `pnpm run pages:build` also builds it for the static demo: under the site's path (`SITE_BASE`, which its Vite config reads), with the mock API as JSON files that the API client finds through `<meta name="prerender-pay:api">`. With neither, nothing changes ([how](../../README.md#the-static-demo-on-github-pages)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - the page model (normalise → split → validate → canonical);
  - the handshake rules: the URL wins, and a missing channel fails loudly;
  - payments resolution;
  - the stores and the checkout model, including the default-state rules;
  - the metrics side-effect guard;
  - `loadTranslations` and `createI18nFor`: the messages arrive precompiled, an unknown locale throws, two instances in different locales used alternately never mix text, and every message of every locale renders exactly as written;
  - every key the components pass to `t()` exists in the translation files;
  - fixture consistency.
- **Browser mode** ([`test/browser`](test/browser)): the test page plays the host. It embeds the **built** checkout in an iframe, answers the handshake, and checks that:
  - Ready fires exactly once;
  - the metrics message arrives;
  - the order of requests is hello → settings → API calls and the page's translations chunk (no other locale's) → method chunk;
  - a slow host delays Ready by its reply delay;
  - with a slow translations chunk, the skeleton stays, no raw key is ever in the page (hidden parts included), and Ready fires once.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## Styling: Park UI for Vue

The UI uses Park UI's theme and recipes on **Ark UI Vue** components, the same theme and recipes as the React variants.

- Park UI's CLI and registry serve React and Solid components only, so the theme and recipes were added with the Park UI CLI. Each `@ark-ui/react/anatomy` import in the recipes was rewritten to `@ark-ui/vue/anatomy`, the same transform the upstream registry applies for Solid.
- The Vue wrappers in [`src/components/ui`](src/components/ui) apply each recipe to its Ark UI part with Panda's own Vue runtime (`styled`, `createStyleContext`).
- There is no custom CSS.

Version notes, pinned exactly in `package.json`:

- **Panda CSS 1.12.3**, not 2.x. Panda 2 removes `createStyleContext`, which every Park UI component uses, and stops injecting presets. Upstream Park UI is built on Panda 1.8.1, and 1.12.3 is the newest 1.x.
- **TypeScript 6.0.3**, not 7.x. TypeScript 7 is the native compiler, and it no longer exposes the compiler API that `vue-tsc` relies on.
- **Ark UI 5.40.1.** It works with the Park UI recipes; upstream pins 5.30.0.
- **vue-i18n 11.4.23.** It's the newest release at least 30 days old. 11.6.0 was already on npm, but too new for the release-age gate.
- **@intlify/unplugin-vue-i18n 11.2.8** (dev only). It's the newest release at least 30 days old; 11.2.10 is too new for the gate. It names the devtools flag `__VUE_I18N_PROD_DEVTOOLS__`, which vue-i18n 11 no longer reads, so `vite.config.ts` still defines `__INTLIFY_PROD_DEVTOOLS__: 'false'` itself.
- **Typing workaround:** Panda's generated Vue types reject valid props under vue-tsc. Each wrapper is cast to a loose component type in [`park.ts`](src/components/ui/park.ts), and the runtime is unchanged.
- **Controlled radio group:** Panda's Vue `styled()` keeps `modelValue` for native inputs only. So the method picker uses Ark's `useRadioGroup` with `RootProvider`.
- **`staticCss`:** it lists the eleven recipes the checkout uses with every variant (`['*']`). Panda's extractor can't see variants applied through `RootProvider`, and the list is the same in all six projects, so every variant ships the same recipe CSS.
- **The Park UI CLI was pointed at the upstream registry files.** park-ui.com was unreachable during the build, so the CLI 1.0.1 read the registry JSON committed in the MIT-licensed upstream repo (`cschroeter/park-ui`, `website/public/registry`).
- **The `canvas` token and the `l1`–`l3` radii** were added to `panda.config.ts` by hand. They have the same values as the upstream preset.

## How it compares

| | This SPA | [`vue-ssg`](../vue-ssg) | [`vue-ssr`](../vue-ssr) |
|---|---|---|---|
| First HTML | Empty `#app` | The form, prerendered per market × locale × journey | The form, rendered per request |
| LCP | ≈ Ready | Much earlier | Early |
| Ready | After the whole chain | ≈ SPA (the same live calls gate it) | After hydration + handshake |
| The customer sees first | A blank frame, then a skeleton | The form, disabled until Ready | The form, unresponsive until hydrated |
| Measured, LCP / Ready ([committed run](../../docs/FINDINGS.md#the-committed-run)) | 772 / 744 ms | 216 / 792 ms | 324 / 994 ms |
| Infrastructure | A CDN | The same CDN, more files | A server on every request |

The React equivalent is [`react-spa`](../react-spa). [`showcase`](../showcase) runs all six side by side, and [`edge`](../edge) explains the URL resolution.

<!-- links:further-reading -->
## Further reading

- [Read the full write-up on eduardoac.dev](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Optimising a payment frontend's critical path](https://eduardoac.dev/speaker/optimising-payment-frontend-critical-path-from-16s-to-under-3s?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The conference talk behind this demo](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:further-reading -->

<!-- links:author -->
## About the author

Created by [Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs). More talks, articles and the full write-up at [eduardoac.dev](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).
<!-- /links:author -->
