# Engineering decisions, version pins and workarounds

This is the decision log behind the repository: what was chosen, why, and what broke along the way. It's written for anyone who maintains the repo, upgrades a dependency or copies a pattern into their own app. Each project README covers its own details. This file collects the decisions that cut across projects, plus the reasons that the code alone doesn't show.

Recorded on 25 December 2026, when the repository was built, and kept up to date since.

## Version pins

Every project pins exact versions. Each pin is the newest release that's at least 30 days old: `minimumReleaseAge` in `pnpm-workspace.yaml` enforces it, for transitive dependencies too. Where that release broke something, the last working one is pinned.

| Package | Pinned | Why |
|---|---|---|
| `@pandacss/dev` | 1.12.3 | Panda 2.x removes `createStyleContext`, which every generated Park UI component uses, and stops injecting presets automatically. 1.12.3 is the latest 1.x. Upstream Park UI pins 1.8.1. |
| `typescript` | 6.0.3 | TypeScript 7.x is the native port. It no longer exposes the classic compiler API that `vue-tsc`, Next.js type checking and the Park UI CLI (through ts-morph) rely on. |
| pnpm | 12.23.0 (`packageManager`) | The newest pnpm at least 30 days old. pnpm 12 reads `minimumReleaseAge` and `allowBuilds` from `pnpm-workspace.yaml`, not from `.npmrc`. |
| `@ark-ui/vue`, `@ark-ui/react` | 5.40.1 | It typechecks clean with the Park UI components. |
| `vue` 3.5.46, `vue-router` 5.5.1, `pinia` 4.1.0, `nuxt` 4.7.0 | ≥ 30 days old | |
| `vite-ssg` | 28.3.0 | vite-ssg 29 is less than 30 days old. 28.3.0 supports Vite 8 and vue-router 5, and mounts the same way (`createApp` unless `hydration: true`). |
| `react` 19.3.1, `next` 16.4.6 | ≥ 30 days old | Next.js builds with Turbopack. |
| `vue-i18n` | 11.4.23 | The newest release at least 30 days old. 11.6.0 was on npm but too new for the gate. |
| `@intlify/unplugin-vue-i18n` | 11.2.8 | The newest release at least 30 days old; 11.2.10 was too new. It names the devtools flag `__VUE_I18N_PROD_DEVTOOLS__`, which vue-i18n 11 doesn't read, so the projects define `__INTLIFY_PROD_DEVTOOLS__` themselves. |
| `server-only` | 0.0.1 | The only release (2022). Next.js resolves it to a no-op on the server and fails the build when a Client Component imports it. |
| `@nuxtjs/i18n` | 10.6.0 | The newest release at least 30 days old; 10.8.0 was too new. |
| `i18next` 27.2.9, `react-i18next` 18.0.3 | ≥ 30 days old | i18next 27.2.17 and react-i18next 18.0.5 were on npm but too new for the gate. |
| `vite` 8.3.8, `vitest` 5.1.2, `playwright` 1.65.1 | ≥ 30 days old | Browser Mode (`@vitest/browser-playwright`) runs against each built output. |
| `aws-cdk-lib` 2.278.0, `aws-cdk` 2.1149.0, `constructs` 10.8.1 | ≥ 30 days old | |
| `esbuild` 0.28.2, `vite` 8.3.8 (vue-ssr only) | direct dev dependencies | esbuild is Vite 8's optional peer (`^0.27 \|\| ^0.28`), apart from Panda's esbuild 0.25. `scripts/client-only-stubs.ts` imports Vite's types. pnpm's strict `node_modules` doesn't hoist either one. |
| Node | 24 (`.nvmrc`) | Node 24 runs TypeScript files directly (type stripping). Every Node script is TypeScript: the root checks, the edge server and its tests, the preview and SSR start servers, the prerender, the measure script and the CDK app. There's no build step and no loader. |

`@park-ui/panda-preset` 0.43.1 is broken on npm (its postinstall runs `bun`), so it's not used.

## Repository structure

| Decision | Why |
|---|---|
| pnpm workspaces, and every project self-contained | `pnpm install && pnpm start` runs the whole demo. Any project can also be copied out of the repo and still install, build and test. `scripts/check-standalone.ts` proves it, and CI runs it per project. |
| Node scripts in TypeScript, run directly by Node 24 | One language across the repo, typed end to end, with nothing to compile. The `.d.mts` shims that typed the old `.mjs` helpers are gone. Each project's type-check covers its `scripts/`, and the root has `pnpm run typecheck`. JavaScript stays only where a runtime needs it: the CloudFront Function (the CloudFront Functions runtime is JavaScript only), the PostCSS configs and the Turbopack loader. |
| pnpm, with a 30-day `minimumReleaseAge` and build scripts blocked except esbuild's | A compromised release has a month to be caught before it can land here. Strict `node_modules` makes "declare every package you import" a hard failure rather than a convention, and it caught two undeclared imports in vue-ssr. `check-standalone` writes the same settings into each standalone copy. |
| Contracts, fixtures, links and the edge function copied into each project that needs them | No cross-project imports, yet one canonical source in `contract/`. `scripts/check-sync.ts` fails on any drift. |
| The SSG projects keep a byte-identical copy of their SPA's `src/` in `src/spa/` | The "no rewrite" claim becomes a test. A change to the SPA must be synced, or CI fails. |
| Every link back to the author comes from `contract/links.json` | One source of truth. `scripts/readme-links.ts` renders the README link blocks, with UTM parameters. Pages that aren't published yet are marked `pending` and link to a fallback. |
| A leak scan before every commit (`scripts/check-leaks.ts`) | The demo is fictional. The scan looks for secrets and internal hostnames, plus a local-only term list when it's present. |
| A standalone copy gets `packages: [.]` in its `pnpm-workspace.yaml` | pnpm 12 refuses a workspace file with no `packages` list ("packages field missing or empty"). Narrowing it to the project itself keeps the root's `minimumReleaseAge` and `allowBuilds` in force outside the repo. |
| CI pins `actions/checkout` v6.1.0 | The repository uses SHA-256 object IDs. Older checkouts initialise a SHA-1 repository and can't fetch a 64-hex commit ("couldn't find remote ref"); v6.0.3 fixed it, and v6.1.0 is the newest release at least 30 days old. |

## UI: Park UI only

| Decision | Why |
|---|---|
| React: components generated by the Park UI CLI 1.0.1, committed as generated | Rule: one design system, and no custom CSS in any variant. |
| Park UI sources taken from the MIT-licensed upstream repository | The CLI registry was unreachable during the build. Each project README credits upstream. |
| Vue: Ark UI Vue components with the Park UI recipes, in thin wrappers | Upstream Park UI ships almost no Vue components, and the CLI registry serves React and Solid only. |
| `staticCss` lists the 11 checkout recipes explicitly, in all six variants | The extractor can't see every variant used through `RootProvider`. Every variant ships the same CSS, so the comparison stays fair. |
| `HStack` always gets an explicit `gap="2"` | Panda's default `HStack` gap is a raw `8px`, which breaks the tokens-only rule. |
| A `codegen:prepare` hook in every `panda.config.ts` drops one `/* @__PURE__ */` comment | Panda 1.12.3 generates `jsx/is-valid-prop.mjs` without memoisation: it strips `memo(` but keeps the annotation in front of a bare arrow function, and Rolldown warns (`INVALID_ANNOTATION`) on every build. The comment does nothing there, and dropping it keeps the warning on for our own code. |
| The showcase's race frame heights are size tokens in its `panda.config.ts` (`raceFrame.base`, `.md`, `.lg`, `.xl`), not in `src/theme` | Its `src/theme` is a byte copy of the checkouts' theme (`check-sync`), so the showcase's sizes of its own live outside it. They're tokens, so the tokens-only rule holds. |
| Each race frame is as tall as the whole checkout at its breakpoint's column width, not scaled | The checkout is shown at full size, cut off nowhere. Narrow columns wrap more, so the height is per breakpoint: the longest page measured 976 px at 200 px wide (md), about 810 px at 290 px (lg), 760 px from 375 px (xl). A cross-origin frame can't report its height without a contract change, so the heights are fixed tokens, with some room to spare at the wider end of each breakpoint. |
| Vue radio cards use Ark's `useRadioGroup` and `RadioGroup.RootProvider` | Panda's Vue `styled()` swallows `modelValue`. |
| CLI quirks | The CLI needs `compilerOptions.baseUrl` while it runs, but TypeScript 6 deprecates `baseUrl`, so it's added only for the CLI run. CLI 1.0.1 files slot recipes under `recipes`; Panda 1.x still generates their slot classes, so they're kept as generated. |

## The start-up chain and the SSG wrappers

| Decision | Why |
|---|---|
| Replace, don't hydrate, in both SSG wrappers | The client restores state, runs the whole upgrade, then mounts, and the live render replaces the prerendered DOM. There are no hydration mismatches, and the upgrade can change anything before the first live render. The cost is rendering again what's already on screen. A hydrate mode is a stretch goal. |
| vue-ssg: the client uses `createApp` (no hydration) and awaits the setup callback before mounting | That's how vite-ssg 28 behaves without `hydration: true`. Vue's mount clears the container, so it replaces. |
| vue-ssg: stand-ins are skipped when vite-ssg calls `createApp()` with no route | vite-ssg calls it once to read the routes. |
| vue-ssg: the build drops beasties, `.vite/` and the unrendered `ssg/index.html` | Only the per-route pages and their assets ship. |
| react-ssg: a 69-line prerender script instead of a framework | A Vite client build, a Vite SSR build, then `renderToString` per page into the client's HTML. The browser entry uses `createRoot`, which replaces the DOM. |
| React SPA: method chunks load with a small non-suspending loader, not `React.lazy` | React 19 throttles Suspense reveals by about 300 ms. That made the React SPA's Ready about 360 ms, against 35 ms for Vue, on the same chain. The loader renders nothing until the chunk arrives, and never suspends. |
| React state: a small external store (`useSyncExternalStore`) with the same three phases as the Vue Pinia store | Both frameworks run the same chain, with the same phases and sources. Framework-agnostic modules (services, payments, SDK stubs, runtime context) are copied verbatim from the Vue SPA. |
| Ready fires in a layout effect after the reveal (React) | `flushSync` inside an effect would warn. |
| `hostStartTime` is optional in the host settings contract | It's unknown at build time. `assertCompleteSettings` checks it once settings arrive. |
| Experiments are left out | At build time there's no user and no arm, so a prerender renders control, and users in a variant briefly see control. This is documented as a pitfall. An experiment arm is a stretch goal. |

## The SSR variants

| Decision | Why |
|---|---|
| Nuxt: no `pages/` (`app.vue` only), `components: false`, `srcDir: src/` | One page, the same component tree as the SPA. |
| Nuxt and Next.js stub the card SDK in the server build | The RO and GR deposit pages default to card, and the card SDK touches `window`. |
| Next.js: the card SDK stub is a Turbopack loader rule with a path condition: `{ all: [{ not: 'browser' }, { path: /(^\|[\\/])src[\\/]sdk[\\/]card-sdk\.ts$/ }] }` | Turbopack's `*` glob doesn't cross `/`. The path is root-relative when the project runs outside the repo, and `check-standalone` caught that. |
| Next.js: `Server-Timing` comes from a custom server (`scripts/start.ts`) that wraps `res.writeHead` | Render time is known only once rendering ends, and the App Router has no hook to add it as a header. API time is collected per request in a `globalThis` map. |
| Next.js: values are injected with `compiler.define` (`__PRERENDER_PAY_*__`, `__APP_VERSION__`, `import.meta.env.DEV`) | The same build-time constants as the Vite variants. |
| Ready in SSR = the default method has hydrated AND the handshake has finished | The same definition as the other variants. |
| SSR data fetches go through the edge with `x-prerender-pay-origin: server` | The edge applies the smaller server-to-API latency of the active network profile. When run standalone, each SSR project serves its own mock routes. |

## Translations

| Decision | Why |
|---|---|
| vue-i18n in the three Vue variants, i18next with react-i18next in the three React ones | Standard, widely used libraries instead of a hand-rolled translator. The copy is in `contract/translations/{locale}.json`, the same files for both. |
| One factory per project, `createI18nFor(locale, messages)`, and no module-level instance | A new instance per SPA start, per prerendered page and per SSR request. A build loop and a server render many pages in one process, so a shared instance would carry one page's locale into the next. Unit tests alternate two locales, and the SSR tests send concurrent `pl-PL` and `el-GR` requests. |
| No `.use(initReactI18next)` | It stores the instance in react-i18next's module-level default, which every tree without a provider would share. Each tree gets its instance from `<I18nextProvider>` instead. A unit test renders without a provider and gets the raw key back. |
| Translations are source, not an API: `src/translations/` in the SPAs and Next.js, `i18n/locales/` in Nuxt | A page's text ships with the code it belongs to, from the same build, and is versioned with it. There's no translations endpoint to deploy, cache or keep in step with a release. Each project keeps its files where its framework expects them. |
| SPAs: one lazy chunk per locale (`import.meta.glob`), loaded inside the existing `Promise.all` | The page loads its own locale only, and the waterfall still shows it next to player and eligibility. The chunk name is hashed, so it's cached with the other assets. No Suspense and no HTTP backend plugin: i18next gets the messages on init (`resources`). The skeleton stays until Ready, so customers never see a raw key. A browser test delays only the translations chunk to prove it. |
| Vue: messages precompiled at build time with `@intlify/unplugin-vue-i18n` | vue-i18n's recommended production setup. The runtime build ships without the message compiler. |
| Vue SPA: vue-i18n is installed after the skeleton has mounted | `useI18n()` finds the instance through the app's `provide`, and every component that calls it is created later, under the hidden checkout. |
| SSG: the build bakes the text in, and the client upgrade loads it again | The prerender bundles the SPA's own translation files. The upgrade loads the same file as the SPA's lazy chunk, so the first live render matches the prerendered text. A browser test compares the two. |
| Nuxt: `@nuxtjs/i18n`, with `no_prefix` and no browser detection | The official module gives each request its own instance and loads locale files lazily. The locale comes from the page model (host and query), so a plugin that runs after the module's sets it with `setLocale`. In the browser, the module fetches the page's messages from its `/_i18n/…/messages.json` route before hydrating: one small request, which the docs report. |
| Nuxt: no `i18n/i18n.config.ts` | The module loads it lazily in the browser, a round trip of its own before the messages request (about 150 ms here). Its options would only be defaults or silence warnings that complete keys never trigger. |
| Nuxt: the module's default message delivery | `dropMessageCompiler` breaks it, because that route serves source strings that the browser compiles (the hydration mismatch it caused is how this was found). `experimental.preload` doesn't remove the request in 10.6. |
| Next.js: translations imported on the server, then passed to the client checkout in its props | The App Router pattern for translations: the server component loads the locale's file in the same `Promise.all` as the API calls, and only that locale reaches the browser, in the RSC payload. The checkout makes its i18next instance from its props: once per request on the server, and from the same messages in the browser, so hydration matches with no translations request. No routing library, because the locale isn't in the path. |
| Typed translation keys: the reference locale's file is the schema | vue-i18n (`DefineLocaleMessage`, declared by hand in Nuxt too, because the module generates it only under `nuxt dev`) and i18next (`CustomTypeOptions`), as their docs recommend. i18next then rejects unknown keys at compile time. vue-i18n's `t()` accepts any string, so a unit test in the Vue SPA checks every key the components use. |
| Next.js: `import 'server-only'` in the translations loader | The Next.js docs recommend it for a dictionary loader. It found a client import of the loader that had put every locale into the client build. |
| `scripts/check-i18n.ts` rejects `@`, `\|` and stray braces | vue-i18n reads `@` as a linked message and `\|` as plural forms, while i18next doesn't. Either would make the same file render differently in Vue and React. It also checks keys, empty values and placeholders across locales. |
| Text only | Money stays on `Intl.NumberFormat` in every variant, unchanged. |
| vue-i18n build flags: no legacy API, no `<i18n-t>` component, no production devtools, and no message compiler in the SPA and SSG | Smaller bundles. Nuxt keeps the compiler, for the reason above. |

## Edge and infrastructure

| Decision | Why |
|---|---|
| The page in the path, the locale in the query: `/{page}?locale=…` | The URL reads like the product (`https://checkout.prerender-pay.pl/deposit?locale=en-GB`). The brief first put the page in the query (`?page=`); the author changed it. `?page=` is no longer read, so there's one form to resolve and test. |
| An optional `v1.2.0` segment pins a release; without it, the edge serves the current one | Keeps the release model: a pinned file never changes, the current-release alias does. The showcase and the measurements pin the release, so runs stay comparable. |
| The function sends every other page path under a static prefix to the variant's SPA entry | With the page in the path, `/vue-spa/deposit` is no file on S3. Rewriting it at the edge keeps "the SPA is the fallback" true in AWS, not only in the local edge server. |
| en-GB and es-ES in every market | The author asked for English and Spanish everywhere, after each market's own language. 13 market × locale pairs, so 26 prerendered pages per SSG build. |
| Production host names locally are opt-in: hosts file + mkcert, run by you | They need admin rights and a new trusted CA, which a demo shouldn't take on its own. `pnpm run setup:domains` checks and prints the steps. `{market}.localhost` on HTTP 8080 stays the zero-setup default, and the measurements use it. |
| The edge serves root page paths from one variant (`rootCheckout`) | In production one checkout answers `https://checkout.prerender-pay.pl/deposit`. Locally the showcase owns `/`, so only the page paths the function rewrites go to the variant. |
| The fictional brand is Prerender Pay, on `checkout.prerender-pay.{tld}`, with `@prerender-pay/*` packages | It replaced the earlier placeholder brand and hosts. The subdomain must not echo any real product, and the brand names the technique the repo teaches, so screenshots and demos carry the topic. |
| A CloudFront Function, not Lambda@Edge | It runs at every edge location with no network and no imports, in microseconds. The same file runs locally and in AWS. |
| The allow-list is embedded in the function, generated from `markets.json` | CloudFront Functions can't import files. One deploy changes the logic and the list together, so they can't drift the way a KeyValueStore could. |
| The function also maps the mock API onto JSON files | S3 can't key an object by its query string. The local edge answers the API itself, before the function runs. |
| Network profiles are set server-wide with `POST /__edge/session` (with a cookie as well) | Cookies don't cross from `localhost` to `{market}.localhost` iframes over plain HTTP. |
| The CDK app runs as `node bin/app.ts` | Node 24 type stripping, so there's no ts-node or build step. A variant that isn't built is skipped with a warning, so `cdk synth` always works. |
| The SSR variants and the showcase aren't deployed | SSR needs a server on every request. The showcase drives the local edge server's control API. |

## The static demo on GitHub Pages

| Decision | Why |
|---|---|
| Every static Vite config reads `SITE_BASE` (default `/`) | A project site on github.io lives under `/{repo}/`. The default keeps every other build unchanged. |
| The API location comes from `<meta name="prerender-pay:api">`, which `scripts/build-pages.ts` writes into each page | A static host can't key a file by its query string, so the mock API becomes a tree of JSON files, in the layout the AWS deploy uploads. A meta tag, not `import.meta.env`, because `src/services/` is also synced into Nuxt and Next.js, where `import.meta.env` may be undefined. With no document (SSR, prerender) or no meta, the routes stay the dynamic ones. |
| The showcase asks for the file the CloudFront Function would have picked | Pages runs no code per request, so there's no rewrite: the prerendered page (`/vue-ssg/ssg/pl/pl-PL/deposit/`), or the SPA entry copied to its page path (`/vue-spa/deposit/`), with the market in the query. |
| Four variants, no network controls | The SSR variants, latency and bandwidth profiles and cold mode all need code per request. The static showcase says so, and points to `pnpm start` for the rest. |
| The Pages lab runs in the visitor's browser, approximately | A page can't use the DevTools Protocol, but on Pages the checkouts share the showcase's origin and so its main thread. The showcase busy-waits `rate − 1` ms for every ms something else ran, taking a turn every millisecond (`scheduler.postTask`, user-blocking) and before every paint. Against Chrome's 4× and 6× throttling, Ready was within about 10% for the SPAs and 25–30% early for the SSG wrappers; a message loop alone left the SSG wrappers' first paint unslowed, and a user-blocking loop with no delay starved the checkout. Filming is the tab's own recording cropped to the checkout (Region Capture), with the visitor's permission, timed from the checkout's navigation start; without it the run still measures. The recording starts a second before the first load, which kept it from slowing that load. The page labels the slowdown approximate, and the local lab stays the exact one. |

## Measurement

| Decision | Why |
|---|---|
| The checkouts load `web-vitals` 6.2.3 only after their metrics message | INP needs a real interaction and CLS can grow after load, so they're reported later, in `prerender-pay:vitals`. Loading the library as a lazy chunk after the metrics keeps it out of the bytes, requests and timings it would otherwise add. TBT and CLS up to Ready come from the collector's own observers (long tasks, layout shifts), so they're in the metrics message itself. |
| TBT is measured from FCP to Ready, not to TTI | Ready is when this checkout is usable, the demo's own interactive mark. TBT is a lab metric: it means most in the CPU lab (throttled) and is often 0 on a fast machine. |
| The collector adds the plain marks `config`, `session`, `catalog` and `ready` beside the `prerender-pay:` stages | Tools that read User Timing see the serial start-up steps by plain name. They're marked at the stage each step ends, so the two sets never disagree; SSR pages have `config` and `ready` only. |
| The showcase rates each number by the Web Vitals thresholds | TTFB 800 / 1800 ms, FCP 1800 / 3000, LCP 2500 / 4000, INP 200 / 500, CLS 0.1 / 0.25 (web.dev), and TBT 200 / 600 ms (Lighthouse). Google applies them to the 75th percentile of real visits; here they rate one load or a median, as a guide. Ready and the LCP → Ready gap have no threshold and stay neutral. The rating is in each card's tooltip too, so colour isn't the only cue. |
| "Simulate a slow phone" is a preset, not a mode | It sets the existing controls (high latency, slow 4G, 4× lab CPU) and puts them back when switched off, so every number it produces can be reproduced with the controls alone, and the export records the same profile and bandwidth as any other run. |
| The timelines use a 200-column grid | Park UI has no timeline component, and the rule is no custom CSS. A Panda `Grid` with every column line generated through `staticCss` places segments to 0.5% of the scale with token props only. |
| Measure in Playwright Chromium, not an embedded browser pane | Embedded panes (IDE and app preview panes) drop paint timings inside iframes, most often for the frames that paint first, the SSR ones; a Playwright run of the same showcase reports them every time. They also pause rendering when hidden, so React SSR's streamed boundary never appears. |
| The Side by side race has no tabs | Watching the variants start together is the point. The Single variant and Presentation tabs were removed at the maintainer's request; a single selected variant still loads alone. Concurrent runs share the CPU and the downlink, so their results are tagged `order: "concurrent"` and get their own rows, and the cost panel prefers runs loaded alone. For headline numbers, select one variant or use `pnpm run measure`. |
| The showcase is a home page and three experiment pages, routed by the URL hash | The race, the lab and the costs on one page was too much at once. The home page shows the six variants and links the race, the lab run and the costs, each on its own page, with "About this demo" at the bottom of every page. Hash routes need no server rewrite, so the same build works behind the edge and on GitHub Pages. The pages share one state: the race and the lab use the same controls, and the costs page reads the race's results. Every page stays mounted, so the race keeps its loaded checkouts; while a run is in progress the links don't navigate, because a hidden frame doesn't paint. |
| The costs page measures its own baseline, each checkout alone, as shipped | The costs compare strategies, so they need numbers with nothing competing: each checkout loaded alone, N times, with the default start-up chain, the prerendered SSG page and a host that replies at once. Only the settings that change those numbers are shown (page, network, cache, runs). One frame takes every checkout in turn, under its own host slot (the host tells frames apart by their window), shown only while it runs because a frame off screen doesn't paint; the race's per-checkout Web Vitals cards stay on the race. Its rows replace earlier runs loaded alone, so the medians describe one network. |
| The race and the costs page say what the run means for the customer, in sentences | A visitor shouldn't have to decode a table of medians to see the trade-off (brief §5: "a visitor understands the trade-offs without reading code"). The sentences compare the two moments the customer feels, the form on screen (LCP) and Pay working (Ready), each strategy against its SPA. A difference within either row's P90 − median spread reads "about the same", the rule `pnpm run compare` uses, so noise isn't sold as a win. One row per variant, chosen as the costs page chooses: loaded alone before raced, the shipped chain before an opt-in one, never the SPA fallback. The home page's trade-off table and the per-project "How it compares" tables use the same customer framing: before the form, the form, the wait until Pay works, Pay works, who pays. |
| The race is a Vue row over a React row, one column per strategy, with full-height frames, accepting that the React row starts off screen | Aligned columns put each variant over its counterpart in the other framework. Showing each whole checkout at full size was chosen over fitting both rows in the window: a row is about 930 px tall, so in most windows the React row's checkouts start below the fold when the race begins (scrolled to the Vue row's top). Chrome doesn't paint cross-origin frames that are wholly off screen, so the React row's LCP can be missing ("n/a") and its timings late. Select one framework, or one variant, for numbers you can rely on. |
| The race cards have a fixed height before anything loads | Timings are always rendered ("…" until known), the status sits on the title line, and the description is truncated to one line, so nothing shifts while the checkouts render. |
| The showcase names its timings by their Web Vitals terms: TTFB, FCP, LCP, plus Ready | "First byte", "Visible" and "Usable" were plain words for metrics readers already know by name. Each card shows them in a row, a label over each value, with its unit, as before. Ready isn't a Web Vital: it's this demo's own mark (the form usable with live data), and its header says so. The lab strips, the results and the cost panel use the same names. |
| The showcase's "cold" mode is `no-store` at the edge only | The browser's memory cache may still hit. For a truly cold cache, `pnpm run measure` gives each run a fresh browser context. |
| `pnpm run measure` loads each checkout top-level, with no host | There's no handshake wait, so the numbers are the checkout's own. The showcase can add host delay on purpose. |
| Resources are classified by file extension before `initiatorType` | A `link` preload of a `.js` file is a script. |
| The Next.js build report counts every chunk in `.next/static` (708,925 B, polyfills included) | The showcase and the measure script count only what a page actually loads (177 KB). |

## Known gaps

- The React SPA ships 403 KB of JS against the Vue SPA's 219 KB with the same components. That's worth profiling before drawing framework conclusions from the React numbers.
- Stretch goals:
  - a hydrate-vs-replace toggle in both SSG wrappers;
  - a per-market tree-shaken SPA as a seventh variant;
  - Lighthouse CI budgets;
  - an experiment arm.
