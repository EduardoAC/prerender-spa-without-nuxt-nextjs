# React SPA checkout with runtime market resolution: the baseline before adding SSG

This is a React 19 + Vite single-page app (SPA) that decides everything at runtime: the market from the hostname, the locale from the query string, the journey from the path, and the payment methods from an eligibility API. It runs an explicit, measurable start-up chain, with one lazy chunk per payment method.

**When to use this:** it's the "before" picture for React. Use it to see what a client-rendered SPA serialises at start-up, and as the unchanged app that the [prerender wrapper](../react-ssg) turns into static HTML without Next.js.

## What it demonstrates

It's the same chain as the [Vue SPA](../vue-spa#what-it-demonstrates), step for step, so the two frameworks can be compared fairly:

| # | Stage | Where |
|---|---|---|
| 1 | **HTML:** an empty `#root`. The frame is blank. | [`index.html`](index.html) |
| 2 | **Bootstrap:** entry JS and CSS, error monitoring first, the runtime context from the URL, then the **skeleton** is painted (synchronously, with `flushSync`). | [`src/main.tsx`](src/main.tsx) |
| 3 | **Settings handshake** with the host over `postMessage`. It's sequential. | [`handshakeStep`](src/startup/chain.ts) |
| 4 | **One parallel group:** player, eligibility, and the locale's translations chunk. | [`liveDataStep`](src/startup/chain.ts) |
| 5 | **Init the state**, then **payments resolution**, then the checkout renders **hidden** under the skeleton, inside an `<I18nextProvider>` with a new i18next instance from the translations. | [`initStoresStep`](src/startup/chain.ts), [`src/App.tsx`](src/App.tsx) |
| 6 | **Each method is its own chunk**, requested only now. It's loaded without suspending: see below. | [`src/methods/lazy.ts`](src/methods/lazy.ts) |
| 7 | **Ready** when the default method mounts: the skeleton goes and the form is revealed in the same commit. | [`src/App.tsx`](src/App.tsx) |

Each stage leaves a `performance.mark('prerender-pay:…')`.

### Opt-in start-up scenarios: the chain before and after shortening it

The same opt-in scenarios as the [Vue SPA](../vue-spa#opt-in-start-up-scenarios-the-chain-before-and-after-shortening-it). The default chain is already short: local flags, no remote config, one parallel group. To see what a longer chain costs, and what shortening it moves, add `?startup=` to the page URL (or pick **Start-up chain** in the [showcase](../showcase)). Same build, same features, same data ([`contract/startup.ts`](src/contract/startup.ts), [`remoteSetupStep`](src/startup/chain.ts)):

| `?startup=` | After the handshake | What it shows |
|---|---|---|
| *(none)* | the parallel group | The chain as shipped |
| `serial` | **await** remote flags (`/api/flags`), then **await** remote config (`/api/{market}/config`), then the parallel group | Each awaited call pays a round trip to the origin plus its server's wait (120 ms for flags, 20 ms for config, assumed and applied by the edge), one after the other |
| `fixed` | local flags at once, the remote flags refreshed in the background, and the config request **inside** the parallel group | The same calls, shortened: two fixes, each moving Ready only |

In `fixed`, the late flags answer is never applied to a form the customer may be filling in, and the session calls still wait for the handshake, because the session comes from the host's settings. The stage marks `flags:start`, `flags:end`, `config:start`, `config:end` and `flags:refreshed` show each step. Browser tests check the request order of both scenarios.

**Why not `React.lazy`?** A `React.lazy` form suspends, and React 19 throttles the reveal of a suspended boundary by about 300 ms. In the showcase that showed up as a React-only delay before Ready of about 300 ms. The method chunks here render nothing until they arrive, then the form, which is what the Vue SPA's `defineAsyncComponent` does. The comparison measures the rendering strategy, not this one framework detail.

### State in three honest phases, without a library

[`src/stores/store.ts`](src/stores/store.ts) is a tiny external store read with `useSyncExternalStore`. It uses the same phases as the Vue SPA's Pinia stores:

- **foundations:** context and translations;
- **configuration:** host settings;
- **session:** player and eligibility;
- **payments.**

Each phase is `null` until the lifecycle produces it, and carries a `source` (`stand-in` or `live`). The state is plain and serialisable on purpose, so the prerender wrapper can render it on Node and restore it in the browser.

The UI is presentational ([`src/components/checkout`](src/components/checkout)). It renders the same markup and `data-testid`s as the Vue components, including the neutral "no session yet" states.

### Translations with react-i18next

The copy lives in [`src/translations/{locale}.json`](src/translations), one file per locale. It's part of the app's source, like its components: the same files the Vue variants use, synced from the repo's `contract/` and checked by `scripts/check-i18n.ts` at the root.

- **One lazy chunk per locale.** [`loadTranslations(locale)`](src/startup/translations.ts) is an `import.meta.glob` with dynamic imports, so Vite emits `assets/{locale}-{hash}.js` per locale, and the page loads only its own. The chunk is requested inside the step 4 `Promise.all`, next to player and eligibility, so the waterfall still shows it. Its name is hashed, so it's cached like any other asset. An unknown locale throws.
- **i18next gets the messages on init** (`resources`), which is what i18next recommends when they're bundled with the app: no HTTP backend plugin, and no Suspense (`react.useSuspense: false`).
- **[`createI18nFor(locale, messages)`](src/services/i18n.ts)** makes a new i18next instance with `createInstance()`, for the resolved locale only: `fallbackLng: false`, no language detection, `{name}` placeholders (`interpolation.prefix/suffix`), and `escapeValue: false` because React escapes. `initAsync: false` makes it ready before the first render.
- **[`App.tsx`](src/App.tsx) builds the instance from the translations in the store**, in the same render that first shows the hidden checkout, and passes it down with `<I18nextProvider>`. The skeleton has no translated copy, so customers never see a raw key. A failed chunk load takes the start-up error path.
- **No `.use(initReactI18next)`.** That plugin stores the instance in react-i18next's module-level default, which every tree without a provider would share. On a server that means across requests, so each tree gets its own instance from a provider instead. A unit test renders without a provider and gets the raw key, which proves nothing was registered globally.
- **Typed keys.** [`src/services/i18n.ts`](src/services/i18n.ts) declares the translation file as i18next's resource type (`CustomTypeOptions`), the documented setup, with `{` and `}` as the placeholder delimiters. `t()` then accepts only keys that exist, so a typo fails the type-check. That's also why the view model types `market` and the method ids as unions ([`types.ts`](src/components/checkout/types.ts)): a key built from a template literal must name real keys.
- **Text only.** Money stays on `Intl.NumberFormat` ([`src/services/money.ts`](src/services/money.ts)).
- **The i18n library.** With i18next and react-i18next, the page loads 402 KB of JS instead of 346 KB with the old hand-rolled translator (+56 KB). Ready moved from 2778 to 3059 ms (+281 ms), and so did LCP, because the form is revealed at Ready. Bundling the translations as a lazy chunk changed almost nothing (+2 KB, +8 ms): i18next doesn't compile messages, so the chunk replaces the JSON fetch one for one. Measured over 5 cold runs × 4 pages per run, so 20 loads per variant in each, 4× CPU, slow 4G, with the JS served uncompressed from the local edge ([details](../../docs/FINDINGS.md#what-the-i18n-libraries-cost)).

### What's shared with the Vue SPA

The framework-agnostic modules are the same files as the Vue SPA's:

- [`src/services`](src/services): monitoring, logger, API client, host adapter, flags, money formatting. `i18n.ts` is the one exception: i18next here, vue-i18n there;
- [`src/payments`](src/payments);
- [`src/sdk`](src/sdk): the pretend card SDK that touches `window` as soon as it's imported;
- [`src/startup/runtime-context.ts`](src/startup/runtime-context.ts).

The contracts in [`src/contract`](src/contract) are synced copies of the repo's `contract/`.

## Run it

```bash
pnpm install
pnpm run dev            # http://localhost:5176/react-spa/deposit?locale=pl-PL (mock API included)
pnpm run build          # tsc + vite build → dist/index-v1.2.0.html, dist/index.html, dist/build-report.json
pnpm run preview        # dist/ + mock API on :4173
pnpm test               # unit tests
pnpm exec playwright install chromium   # once
pnpm run test:browser   # Vitest Browser Mode against the built dist/
```

Open `http://pl.localhost:4173/react-spa/v1.2.0/deposit?locale=pl-PL`. URL settings: `&method=card`, `&channel=ios`, `&theme=dark`.

Inside the monorepo, use `pnpm -C projects/react-spa run build` and `pnpm -C projects/react-spa test`. Copied out of the repo, it still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

**On GitHub Pages.** The root's `pnpm run pages:build` also builds it for the static demo: under the site's path (`SITE_BASE`, which its Vite config reads), with the mock API as JSON files that the API client finds through `<meta name="prerender-pay:api">`. With neither, nothing changes ([how](../../README.md#the-static-demo-on-github-pages)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - the page model;
  - the handshake rules;
  - payments resolution;
  - the store (immutable updates) and the checkout model, including the default-state rules;
  - the metrics guard;
  - `loadTranslations` (the locale's own JSON; an unknown locale throws) and `createI18nFor`: two instances in different locales, used alternately, never mix text, each tree renders with its provider's instance, and every message of every locale renders exactly as written;
  - fixtures.
- **Browser mode** ([`test/browser`](test/browser)): the test page plays the host and embeds the **built** checkout. It checks that:
  - Ready fires exactly once;
  - metrics arrive;
  - the order of requests is hello → settings → API calls and the page's translations chunk (no other locale's) → method chunk;
  - a slow host delays Ready;
  - with a slow translations chunk, the skeleton stays, no raw key is ever in the page (hidden parts included), and Ready fires once.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## Styling: Park UI for React

The UI components come from the **Park UI CLI**: `init`, then `add button field input radio-card-group card heading text badge skeleton spinner alert table tabs segment-group`. They're committed as generated in [`src/components/ui`](src/components/ui), with the theme and recipes in [`src/theme`](src/theme).

- **The CLI 1.0.1 was pointed at the upstream registry files.** park-ui.com was unreachable during the build, so the CLI read the registry JSON committed in the MIT-licensed upstream repo (`cschroeter/park-ui`, `website/public/registry`). The output is what the CLI writes.
- **Panda CSS 1.12.3**, not 2.x. Panda 2 removes `createStyleContext`, which every Park UI component uses. Upstream is built on Panda 1.8.1.
- **TypeScript 6.0.3**, not 7.x. TypeScript 7 is the native compiler, and it lacks the compiler API the toolchain still uses. This keeps both frameworks on one compiler.
- **Hand edits.** The `canvas` token and the `l1`–`l3` radii were added to `panda.config.ts` by hand, with the same values as the upstream preset (the CLI output misses them). `staticCss` lists the eleven recipes the checkout uses, the same list in all six projects, so both frameworks ship comparable CSS. The CLI's extra recipes (table, tabs, segment group) generate no CSS unless used.
- **Pins:** React 19.3.1, Ark UI 5.40.1, lucide-react 1.80.0, Vite 8.3.8, i18next 27.2.9, react-i18next 18.0.3 (each the newest release at least 30 days old; i18next 27.2.17 and react-i18next 18.0.5 were on npm, but too new for the release-age gate).

## How it compares

| | This SPA | [`react-ssg`](../react-ssg) | [`react-ssr`](../react-ssr) (Next.js) |
|---|---|---|---|
| First HTML | Empty `#root` | The form, prerendered per market × locale × journey | The form, rendered per request |
| LCP | ≈ Ready | Much earlier | Early |
| Ready | After the whole chain | ≈ SPA (the same live calls gate it) | After hydration + handshake |
| The customer sees first | A blank frame, then a skeleton | The form, disabled until Ready | The form, unresponsive until hydrated |
| Measured, LCP / Ready ([committed run](../../docs/FINDINGS.md#the-committed-run)) | 1016 / 987 ms | 220 / 949 ms | 532 / 1390 ms |
| Infrastructure | A CDN | The same CDN, more files | A server on every request |

The Vue equivalent is [`vue-spa`](../vue-spa). [`showcase`](../showcase) runs all six variants side by side.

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
