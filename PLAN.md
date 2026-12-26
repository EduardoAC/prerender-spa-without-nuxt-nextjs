# Build plan

Read `docs/PROJECT-BRIEF.md` first: it is the baseline these milestones implement. Work through the milestones in order. Each milestone ends green, with its README written. Follow the rules in `CLAUDE.md` throughout, especially: self-contained projects, one-line commits, every commit working, and Park UI only.

---

## 0. Shared contracts

These are canonical in `contract/`, and copied into each project that needs them (see `CLAUDE.md`, Rule 1).

### 0.1 Markets, locales and journeys (`contract/fixtures/markets.json`)

| Market | Locales | Currency | Deposit methods (default first) | Withdrawal methods |
|---|---|---|---|---|
| `br` | `pt-BR`, `en-GB`, `es-ES` | BRL | instant-transfer, card | instant-transfer |
| `pl` | `pl-PL`, `en-GB`, `es-ES` | PLN | instant-transfer, card, e-wallet | bank-transfer |
| `ro` | `ro-RO`, `en-GB`, `es-ES` | RON | card, e-wallet | bank-transfer |
| `gr` | `el-GR`, `en-GR`, `en-GB`, `es-ES` | EUR | card, bank-transfer | bank-transfer |

- Journeys are `deposit` and `withdrawal`.
- That gives 13 market × locale pairs × 2 journeys = **26 prerendered pages per SSG project**. English (`en-GB`) and Spanish (`es-ES`) are offered in every market, after its own language.
- `contract/fixtures/` also holds:
  - `player/{market}.json` (name, balance, currency, saved bank account or none)
  - `eligibility/{market}-{journey}.json`
- `contract/translations/{locale}.json` holds the checkout's copy. It's part of each app's source, not an API: the SPAs (and so the SSG wrappers) and Next.js keep it in `src/translations/`, and Nuxt in `i18n/locales/`, where `@nuxtjs/i18n` looks for it.

### 0.2 URL and edge resolution

This is the same shape as production.

```
Production:  https://checkout.prerender-pay.pl/deposit?locale=pl-PL            (…/v1.2.0/deposit pins a release)
Local:       http://pl.localhost:8080/vue-ssg/deposit?locale=pl-PL      (no setup)
             https://checkout.prerender-pay.pl/vue-ssg/deposit?locale=pl-PL  (pnpm run setup:domains)
```

The CloudFront Function (viewer-request, `cloudfront-js-2.0`) resolves the request in four steps:

1. **Market** comes from the host, using a regular expression.
   - Production: `checkout.prerender-pay.{tld}`, with a TLD → market map (`pl`, `ro`, `gr`, `com.br` → `br`).
   - Local: `{market}.localhost` with no setup, or the production hosts over HTTPS after `pnpm run setup:domains` (hosts file + mkcert, run by you).
   - Demo-only fallback: `?market=`, for CloudFront default domains.
2. **Locale** comes from the `locale` query parameter, and must belong to the market.
3. **Page** comes from the last path segment (`/deposit`, `/vue-ssg/deposit`), and must be `deposit` or `withdrawal`. An optional `v1.2.0` segment before it pins a release; without one, the edge serves the current release (`index.html`).
4. **Rewrite** the URI to `/{prefix}/ssg/{market}/{locale}/{page}/index.html` (`index-v{version}.html` for a pinned release).
   - Any other page path under a static prefix goes to that variant's SPA entry (`/{prefix}/index.html`). **The SPA is the fallback.** At the root, only page paths are rewritten.
   - The function also strips nothing from the query string, because the app still reads it.

Things to keep in mind:

- **The browser URL never changes.** Every app derives its page model (`{market, locale, journey, version}`) from the URL it shows: the host, the path and the query (`pageFromPath` in `page-model.ts`), not from a router's state. The SSG and SSR projects use one catch-all route.
- The allow-list of combinations is generated from `markets.json` at build time. It's embedded in the function code, or put in a KeyValueStore. Pick one and document it.
- Document it in the README as a **CloudFront Function rewrite (viewer-request), not Lambda@Edge**. It's lightweight, runs at every edge location, and has no origin round trip.

### 0.3 Mock API

The edge server serves this locally. The static deploy uploads it as JSON files.

- `GET /api/{market}/player`
- `GET /api/{market}/eligibility?journey={journey}`
- `GET /api/flags` and `GET /api/{market}/config`: only the opt-in start-up scenarios call them (`?startup=serial|fixed`, `contract/startup.ts`). The edge adds each server's own wait on top of the round trip; the static deploy doesn't serve them.

Latency is added by the edge server according to the active network profile (see §1).

### 0.4 Host handshake (`postMessage`)

The showcase acts as the host app.

1. The app sends `{ type: 'prerender-pay:hello', variant, version }` to `window.parent`.
2. The host replies `{ type: 'prerender-pay:settings', settings: { channel: 'web'|'android'|'ios', theme: 'light'|'dark', preselectedMethod?, hostStartTime } }`.
   - The showcase can delay the reply (the "host reply delay" control).
3. The app waits for the settings, with a configurable timeout (default 10 s).
   - When the app runs standalone (`window.parent === window`), it uses defaults immediately.
4. Settings can also arrive in the URL (`channel`, `method`). The **URL wins after the client upgrade**, which prevents the "ignored settings" handoff bug (brief §6.5).

### 0.5 Ready and metrics

- The app sends `{ type: 'prerender-pay:ready' }` **once**. That happens when the default method's form is mounted with live data and event handlers attached.
- After Ready, the app finalises LCP (at Ready + 500 ms, or on `visibilitychange`). Then it posts:

```ts
{ type: 'prerender-pay:metrics', variant: 'vue-ssg', runId, page: { market, locale, journey },
  metrics: {
    ttfb, fcp, lcp, ready,                // ms since navigationStart
    readyFromHostStart,                   // ms since settings.hostStartTime
    requests: { total, byType: { document, script, css, fetch, font, img, other } },
    transferBytes: { total, byType }, decodedBytes: { total, byType },
    htmlBytes, jsFiles, jsBytes,
    serverTimingMs?,                      // SSR only, from the Server-Timing header
    stages?,                              // { 'handshake:end': 312, ready: 1890, … }: ms since navigationStart
    tbt?, cls?                            // Total Blocking Time FCP → Ready (long tasks), CLS so far
  } }
```

- **After the metrics message**, and only then, the collector loads the `web-vitals` library (a lazy chunk, so it never counts in the metrics) and posts `{ type: 'prerender-pay:vitals', variant, entry, runId, inp, cls }` whenever INP (after the customer interacts) or CLS changes.
- **The plain step names:** next to the stage marks, the collector marks `config` (at `handshake:end`), `session` (`live-data:end`), `catalog` (`payments:resolved`) and `ready`, at the same times. A server-rendered page fetches its session and catalogue on the server, so it has `config` and `ready` only.

- **The start-up chain:** each variant marks its stages with `performance.mark('prerender-pay:{stage}')` (`bootstrap`, `skeleton`, `restored`, `upgrade:start`/`end`, `handshake:start`/`end`, `live-data:start`/`end`, `i18n`, `payments:resolved`, `hydrated`, `ready`, the ones it has), and the collector reports the first of each as `stages`. The showcase and `measure` show them side by side, so you can see where each variant waits.

- Each project ships the same small collector in `src/contract/metrics.ts`. It's kept in sync with `contract/` by `check-sync`.
- **Side-effect guard:** the collector never runs at build time or during server rendering.

### 0.6 Same UI everywhere

- The checkout has these parts:
  - a header with the market and locale;
  - a player card showing name and balance;
  - a payment method picker (radio cards);
  - the selected method's form (amount field and submit button);
  - a withdrawal-only "saved bank account" section.
- All variants use the same Park UI components, the same theme, the same copy and the same fixtures.
- **Withdrawal default-state pitfall (brief §6.4):**
  - With no session data, the bank-account section must show a neutral placeholder, never "no saved bank account".
  - Each SSG project needs a test proving the prerendered HTML never contains the empty-state copy.

### 0.7 Attribution links (`contract/links.json`)

The canonical list of links that lead back to the creator (`CLAUDE.md`, Rule 6). It's created in M0 and copied into every project. Each entry has `url`, plus `pending` and `fallback` where needed. Every URL here was checked on 25 Dec 2026 unless it's marked pending.

| Key | URL | Status |
|---|---|---|
| `author.site` | https://eduardoac.dev | live |
| `author.about` | https://eduardoac.dev/about | live |
| `author.speaker` | https://eduardoac.dev/speaker | live |
| `author.blog` | https://eduardoac.dev/blog | live |
| `author.projects` | https://eduardoac.dev/projects | live |
| `author.github` | the maintainer's GitHub profile | ask in M0 |
| `talk.guild` | https://guild.host/presentations/wrapping-your-spa-with-lj89a7 | live |
| `talk.page` | https://eduardoac.dev/speaker/prerender-spa-without-nuxt-nextjs | **pending**, fallback `author.speaker` |
| `project.page` | https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs | **pending (confirmed by the author, page to be published)**, fallback `author.projects`. **Primary destination.** |
| `talks.criticalPath` | https://eduardoac.dev/speaker/optimising-payment-frontend-critical-path-from-16s-to-under-3s | live |
| `talks.hybridSsg` | https://eduardoac.dev/speaker/improving-vue-spa-performance-with-hybrid-static-site-generation | live |
| `talks.iframeEvolution` | https://eduardoac.dev/speaker/scaling-a-payment-frontend-20-months-of-engineering-evolution | live |
| `talks.awsMigration` | https://eduardoac.dev/speaker/aws-multi-tenant-frontend-migration-from-console-to-terraform | live |
| `talks.outsideIn` | https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries | live |
| `articles.s3CloudFront` | https://eduardoac.dev/blog/frontend-infrastructure-at-scale-aws-s3-cloudfront-migration | live |
| `articles.initialisationTrap` | https://eduardoac.dev/blog/the-initialisation-trap-in-typescript | live |
| `articles.continuousDeployment` | https://eduardoac.dev/blog/from-release-candidates-to-continuous-deployment-player-cashier-journey | live (neutral link text only) |
| `articles.outsideIn1` | https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment | live |
| `articles.outsideIn2` | https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2 | live |

**Which links each project's "Further reading" uses:**

| Project | Links |
|---|---|
| root README | **project.page (first)**, talk.page, talk.guild, talks.criticalPath, talks.hybridSsg, talks.iframeEvolution, articles.s3CloudFront, articles.initialisationTrap, articles.continuousDeployment, articles.outsideIn1 |
| `vue-spa`, `react-spa` | project.page, talks.criticalPath, talk.page |
| `vue-ssg`, `react-ssg` | project.page, talk.page, talks.hybridSsg, articles.initialisationTrap (the handoff types, brief §6.5) |
| `vue-ssr`, `react-ssr` | project.page, talk.page, talks.criticalPath |
| `edge` | project.page, articles.s3CloudFront, talks.awsMigration |
| `infra` | project.page, articles.s3CloudFront, talks.awsMigration, articles.continuousDeployment |
| `showcase` | **project.page (primary call to action)**, talk.page, talk.guild, talks.criticalPath |
| browser-test sections in any README | articles.outsideIn1, articles.outsideIn2, talks.outsideIn |

---

## Milestones

Commit examples are guidance. Keep messages to one line, and make sure every commit is green. Run all milestones **in one continuous run**, without pausing for approval (`CLAUDE.md`, Rule 2).

### M0 — Repo foundations

- Git is **already initialised** (branch `main`, no commits yet). Don't run `git init` again; check with `git status`. `.gitignore` already exists and ignores `.context/`: keep that line, and extend it for Node. Then add:
  - `.editorconfig`
  - `.nvmrc` (Node 24)
  - `README.md` (a skeleton)
  - `CLAUDE.md`, `PLAN.md`, `docs/PROJECT-BRIEF.md` (they already exist; commit them as they are)
  - `LICENSE` (MIT)
- **Root `package.json`:** `"private": true`, `"packageManager": "pnpm@…"`, `"engines": { "node": ">=24" }`, and orchestration scripts in TypeScript that import only Node built-ins (the workspace list and install settings are in `pnpm-workspace.yaml`):
  - `build`: `pnpm -r --workspace-concurrency=1 --if-present run build`
  - `test`: `pnpm -r --workspace-concurrency=1 --if-present run test`
  - `test:browser`: `pnpm -r --workspace-concurrency=1 --if-present run test:browser`
  - `start`: `node scripts/start-all.ts`. It builds the static variants, starts the edge server (8080), the Nuxt server (3001), the Next server (3002) and the showcase's lab (8090), and serves the showcase at `/`.
  - `measure`: `pnpm --filter @prerender-pay/showcase run measure`
  - `compare`: `pnpm --filter @prerender-pay/showcase run compare <before> <after>`. What changed between two `measure` runs, per variant and metric, with the changes inside the runs' own spread marked, and a warning when the runs' settings differ.
  - `parity`: `pnpm --filter @prerender-pay/showcase run parity`. The same text, `<html lang>` and translations requests in all six variants, on every page.
  - `links`: `node scripts/readme-links.ts`. Rewrites every README's link blocks from `links.json` (`--check` only reports stale ones).
  - `setup:domains`: `pnpm --filter @prerender-pay/edge run setup:domains`. Checks the optional HTTPS setup for the production host names and prints what's missing (`--certs` makes the certificate with mkcert).
  - `typecheck`: `tsc -p tsconfig.json`, for the root scripts.
  - `check`: `node scripts/check-sync.ts && node scripts/check-i18n.ts && node scripts/check-standalone.ts && node scripts/check-links.ts && node scripts/check-leaks.ts`
  - `verify`: `pnpm run typecheck && pnpm run build && pnpm run test && pnpm run check`
- `scripts/start-all.ts` must tolerate projects that don't exist yet, so every commit stays runnable.
- `scripts/check-standalone.ts` runs each project outside the repo, as described in `CLAUDE.md` Rule 1.
- `scripts/check-leaks.ts` scans tracked files for the names in `.context/talk-baseline.md`. It reads that list from `.context/leak-terms.txt`, a local-only file that already exists, with one case-insensitive regex per line. It ignores matches only inside the exact URL of `articles.continuousDeployment` from `links.json`. When the file is missing (for example in CI or a fresh clone), it falls back to generic patterns and **never prints the terms**.
- `contract/`:
  - the fixtures;
  - `page-model.ts` (normalise → split → validate → canonical path and file);
  - `metrics.ts`;
  - `handshake.ts`;
  - `README.md` describing §0.
- `contract/links.json` from §0.7, `CITATION.cff`, and `scripts/check-links.ts`. Ask the maintainer for the GitHub profile URL. It's used only in `CITATION.cff` and JSON-LD `sameAs`. No social-network links (`CLAUDE.md`, Rule 6).
- `scripts/check-sync.ts`. It reads a manifest (`scripts/sync-manifest.json`) listing each copied file or folder and its canonical source, and fails on any difference.
- Commit: `Add plan, shared contracts and copy sync check`.

### M1 — `projects/edge`

- **`src/cloudfront-function.js`**, written to the CloudFront Functions JS 2.0 constraints (no imports, `function handler(event)`).
  - Unit tests load it with `node:vm`.
  - Cases must include the exact example `https://checkout.domain.pl/v1.2.0/deposit?locale=pl-PL` → `/ssg/pl/pl-PL/deposit/index-v1.2.0.html`.
  - Also cover: wrong locale for the market, unknown page, missing version, uppercase input, and the `?market=` fallback.
- **`src/server.ts`**, a dependency-free Node `http` server on port 8080. It:
  - reads `edge.config.json` (prefix → static `dist` path, or a proxy target for SSR);
  - applies **the same function file** to SSG prefixes;
  - serves the mock API;
  - adds latency per network profile and per destination: `none`, `low-latency` (~10 ms to the CDN edge, ~20 ms to the origin), `high-latency` (~20 ms to the edge, ~100 ms to the origin). Static files and SSR assets come from the edge; API calls and SSR documents from the origin; SSR servers call the API within the region (~2–5 ms). Select it with the `x-prerender-pay-profile` cookie set by the showcase;
  - supports a `cold` mode (`Cache-Control: no-store` plus cache-busting);
  - logs each request with its variant.
- With zero targets configured, it still runs and serves the mock API, so it stays self-contained.
- Commits:
  - `Add CloudFront Function resolving market, locale and page at the edge`
  - `Add local edge server with network profiles and mock API`

### M2 — `projects/vue-spa`

- Vue 3, Vite and Pinia, with Ark UI Vue and Park UI recipes (see `CLAUDE.md`, Rule 3).
- The start-up chain must be implemented **explicitly and in this order**, as described in brief §6.1:
  1. An empty `#app` and a skeleton.
  2. Context from the URL.
  3. The host handshake.
  4. `Promise.all` for player, eligibility and the locale's translations (a lazy chunk of the build).
  5. Init the stores.
  6. Payments resolution.
  7. A hidden render.
  8. Each enabled method as a `defineAsyncComponent` chunk.
  9. Reveal, then Ready when the default method mounts.
- Build output: `dist/index-v{version}.html` plus a stable alias `index.html`. Version from `package.json`.
- Tests:
  - unit tests (Vitest) for the page model and stores;
  - browser mode against `dist`, served by a tiny preview server, checking that Ready fires once and the metrics message arrives.
- Commit: `Add Vue SPA checkout with runtime market resolution`.

### M3 — `projects/vue-ssg` (the wrapper)

- `src/spa/` is a **byte-identical copy** of `vue-spa/src`, enforced by `check-sync`. Everything else in this project is the wrapper.
- **vite-ssg** runs with its own Vite config (`vite.ssg.config.ts`) and renders `includedRoutes` from `markets.json`. Use a catch-all route, because the browser URL is the versioned file (see §0.2).
- **Stand-ins at build time:**
  - stub host adapter;
  - static flags;
  - stand-in user with full eligibility;
  - eager imports of every method component;
  - Vite plugin stubs for browser-only SDKs (a fake card SDK is enough).
  - Also: honest optionality for `channel`, and side-effect guards (`import.meta.env.SSR`).
- **State:** serialise the Pinia state into `initialState`.
- **In the client:**
  1. Restore Pinia.
  2. `await triggerClientUpgrade(pageModel)`. The upgrade order is: monitoring first, runtime context from the URL, the real adapter, the handshake, translations, player and eligibility, then re-apply the URL settings.
  3. Mount with **no hydration**: the live render replaces the prerendered DOM.
  4. Send Ready once.
  - Check how vite-ssg 28.x mounts on the client, and configure it so this is true. Document the finding.
- **Post-build:** move `dist/ssg/{m}/{l}/{p}/index.html` to `index-v{version}.html` and keep `index.html` as the alias. Write `dist/build-report.json` with the page count, build ms and dist bytes.
- Tests:
  - the prerendered HTML contains the form before JS runs;
  - the withdrawal HTML has no empty-state copy;
  - after the upgrade, URL settings win, Ready fires exactly once, and metrics arrive;
  - an unknown combination falls back to the SPA through the edge function.
- Commits:
  - `Add vite-ssg wrapper around the unchanged Vue SPA`
  - `Add client upgrade and Ready handoff for prerendered pages`

### M4 — `projects/vue-ssr` (Nuxt 4)

- Use the same components, copied in `src/` and kept in sync where they are identical.
- `app.baseURL = '/vue-ssr/'`. The page reads the host and query on the server, and fetches player and eligibility server-side, with a separate, smaller server-to-API latency. Translations come from `@nuxtjs/i18n`.
- Hydration as normal. The handshake still runs on the client before Ready.
- Add a `Server-Timing: render;dur=…` header. Add `build-report.json`.
- Commit: `Add Nuxt SSR checkout with server-side data fetching`.

### M5 — `projects/react-spa`

- React 19 and Vite, with Park UI React components from the CLI.
- The same start-up chain as M2, using `React.lazy` per method and the same contracts and tests.
- Commit: `Add React SPA checkout with runtime market resolution`.

### M6 — `projects/react-ssg` (the wrapper)

- `src/spa/` is a byte-identical copy of `react-spa/src`.
- Prerender with **a custom `scripts/prerender.ts` of no more than 150 lines** (Vite SSR build plus `renderToString` per combination). That keeps the mechanism readable in one sitting.
  - The stand-ins, upgrade order and tests mirror M3.
  - The client uses `createRoot` and **replaces** the DOM. This keeps parity with the Vue wrapper.
  - A `?hydrate=1` mode using `hydrateRoot` is a stretch goal only.
- Commits:
  - `Add prerender wrapper around the unchanged React SPA`
  - `Add client upgrade and Ready handoff for prerendered React pages`

### M7 — `projects/react-ssr` (Next.js)

- App Router, `basePath: '/react-ssr'`.
- A server component reads `headers()` and `searchParams`, fetches the data, and renders the client checkout with the initial data.
- Add `Server-Timing`, `build-report.json`, and the same tests.
- Commit: `Add Next.js SSR checkout with server-side data fetching`.

### M8 — `projects/showcase`

- React and Park UI. It's served through the edge server at `/`.
- **The host role:** it answers the handshake, sets `hostStartTime`, and offers a host reply delay control.
- **Controls:**
  - framework: Vue, React or both;
  - variants: multi-select up to 6;
  - market;
  - locale, filtered to the market;
  - journey;
  - latency: a named profile, or custom round trips per destination (CDN edge, origin, SSR server → API);
  - bandwidth: unlimited, fast 4G, slow 4G or 3G, as one downlink the edge shares across every response;
  - "each request": what the run pays, per destination, and "your device": the CPU cores and memory the browser reports;
  - cold or warm;
  - number of runs: 1, 5 or 10;
  - "Simulate a slow phone": a preset that sets high latency, slow 4G and a 4× lab CPU, and puts the earlier settings back when switched off (added 26 Dec 2026). The other controls are unchanged.
- **Views:**
  - side by side: a race, a Vue row over a React row with one column per strategy, every variant started at the same moment, each iframe with number cards for TTFB, FCP, LCP, Ready, TBT, INP, CLS and the LCP → Ready gap, coloured good / needs improvement / poor by the Web Vitals thresholds (Ready live, the rest once measured, INP after an interaction), and a timeline from 0 to Ready with the start-up steps as segments, TTFB, LCP and Ready marked and the LCP → Ready gap labelled. Its runs are tagged concurrent and summarised apart;
  - below it, **what this run means for the customer**: the medians in sentences per framework (seen first, Pay works first, each strategy against its SPA, the visible-but-not-usable wait, SSR's first byte), with differences inside the runs' spread called "about the same" (added 26 Dec 2026), and a guide to what each number means for the customer;
  - then **timelines on one scale**: every result row's median load stacked on a shared time axis, with its rated medians;
  - no other views (the single-variant and presentation views were removed, 26 Dec 2026): selecting one variant loads it alone. Every card shows its checkout at full size, in a frame of fixed height per breakpoint, so nothing moves while it renders.
- **Results table per variant:**
  - median and P90 of TTFB, FCP, LCP and Ready; medians of TBT, INP and CLS;
  - request count and transfer KB by type (HTML, JS, CSS, JSON, other);
  - SSR server time;
  - build facts from `build-report.json`: pages generated, build time, dist size.
  - Export as JSON or CSV.
- **"What it costs" panel** per strategy, driven by the measured data where possible:
  - SPA: zero infrastructure, device CPU plus serial waits;
  - SSG: build time, page count and the handoff complexity;
  - SSR: a server per request, server time and hydration.
  - It also covers when SSG fits: predictable content per market × locale × journey.
- **CPU throttling** can't be set from a page, and memory can't be limited at all. The **lab** does the CPU: `scripts/lab.ts` (`pnpm -C projects/showcase run lab`, started by `pnpm start` on 127.0.0.1:8090) loads each selected variant in its own Playwright Chromium with a CDP CPU slowdown (1×, 2×, 4×, 6×), the controls' latency and bandwidth set on the edge, and a cold context, and films it with the CDP screencast. The showcase shows one filmstrip per variant on a shared time axis, with the frames marked visible (LCP) and usable (Ready). It answers pages on localhost only, and loads only known variants' pages: nothing in a request becomes a URL.
- The attribution footer, the "About this demo" panel, and the author meta tags and JSON-LD (`CLAUDE.md`, Rule 6).
- Commit: `Add showcase host comparing all variants side by side`.

### M9 — Reproducible measurement

- Add `projects/showcase/scripts/measure.ts`. It uses Playwright with CDP network and CPU throttling, runs every variant × page N times, and writes `results/{date}.json` plus a Markdown table that's easy to share.
- Commit: `Add Playwright measurement runner with network and CPU throttling`.

### M10 — `projects/infra` (AWS CDK)

- An S3 bucket and a CloudFront distribution. The CloudFront Function is built from a **copy** of `edge/src/cloudfront-function.js`, kept in sync.
- Cache policies: HTML on a short TTL, versioned assets as immutable.
- `BucketDeployment` for the four static projects under their prefixes, the mock API as JSON, and a scoped invalidation.
- The SSR projects are out of scope for this stack. Say so in the README.
- Tests: `cdk synth` plus snapshot or assertion tests. **No AWS credentials are needed for tests.**
- Commit: `Add CDK stack deploying static variants behind the edge function`.

### M11 — CI, docs and discoverability

- GitHub Actions:
  - one job per project, each with its own install (proving self-containment);
  - `check-sync`;
  - the browser tests;
  - `cdk synth`.
- Root `README.md`:
  - H1: *Prerender your SPA without Nuxt or Next.js: static site generation (SSG) for existing Vue and React apps*;
  - a first paragraph answering that in two sentences;
  - the six-variant table;
  - an architecture diagram (Mermaid);
  - a quick start: `pnpm install && pnpm start`, then open `http://localhost:8080`. Also show how to run one project on its own, and how to copy one out of the repo;
  - "what to look at";
  - a "Background" section at the end with the talk link: the only place the talk is named.
- An FAQ that answers search-style questions, such as:
  - "Can I use SSG without Nuxt?"
  - "Can I prerender a React SPA without Next.js?"
  - "SSG vs SSR cost"
  - "Why did LCP improve but time to interactive didn't?"
- `package.json` `description` and `keywords` in every project, plus these repo topics: `static-site-generation`, `ssg`, `prerendering`, `spa`, `ssr`, `vue`, `vue3`, `vite-ssg`, `react`, `vite`, `nuxt`, `nextjs`, `web-performance`, `core-web-vitals`, `lcp`, `cloudfront-functions`, `aws-cloudfront`, `edge-computing`, `park-ui`, `ark-ui`.
- A short "Explore it yourself" section near the top, with run commands.
- The author line, the talk callout, "About the author" and "Further reading on eduardoac.dev" (`CLAUDE.md`, Rule 6). `check-links` runs in CI.
- Commit: `Add CI, documentation and FAQ`.

---

## Decisions made up front

These are pre-answered so the build can run in one go. The maintainer can override any of them at kickoff. If something else comes up, choose the safest reasonable option and record it in `.context/PROGRESS.md`.

1. **Host → market in production:** TLD-based, `checkout.prerender-pay.{tld}` with `pl`, `ro`, `gr` and `com.br` → `br`. Locally it's `{market}.localhost`, with a demo-only `?market=` fallback. **An unknown or invalid combination falls back to the SPA entry (HTTP 200), not a 404.**
2. **How the host chooses SSG vs SPA:** a per-market flag in the host.
   - The showcase plays the host. It has a per-market "entry" toggle (`spa` or `ssg`, defaulting to `ssg` where a prerender exists), as well as choosing variants explicitly.
   - Both entries are always deployed, and the SPA is the fallback.
   - The edge function rewrites only requests under an SSG project's prefix.
3. **Experiments:** left out of the first version. The README explains the pitfall (build renders control; brief §6.4), and an experiment arm is a stretch goal.
4. **Presentation mode in the showcase:** built, then removed on 26 Dec 2026 at the maintainer's request. The showcase is the Side by side race only, and every card shows LCP beside Ready and the gap between them.
5. **The continuous-deployment article link:** keep it, with neutral link text (`PLAN.md` §0.7).
6. **The only question to ask at kickoff:** the maintainer's GitHub username, for `CITATION.cff`, JSON-LD `sameAs` and the repo URL. Try `gh api user --jq .login` first, if the GitHub CLI is signed in.

## Definition of done (run before calling the work finished)

1. Fresh clone check: in a temp directory, `git clone` the local repo, then run `pnpm install --frozen-lockfile && pnpm run verify`. Everything must pass.
2. Run `pnpm start`, open `http://localhost:8080`, and confirm all six variants for every market, locale, journey and network profile. Check that metrics arrive in the showcase.
3. `pnpm run measure`, with results written to `projects/showcase/results/`.
4. `check-standalone` passes for every project.
5. `check-links` passes. Pending pages fall back correctly.
6. The leak scan is clean.
7. `pnpm exec cdk synth` passes in `projects/infra` without AWS credentials.
8. Write a final report into `.context/PROGRESS.md` and the chat:
   - what was built;
   - the commands to try;
   - test results;
   - version pins and deviations;
   - the screenshots or recordings produced for the talk (`.context/talk-baseline.md`, "How the demo should map onto the deck");
   - what's left as stretch goals.

### M12 — The static demo on GitHub Pages

- `scripts/build-pages.ts` (`pnpm run pages:build`) builds the four static variants and the showcase for the site's path (`SITE_BASE`, read by each Vite config), and assembles `_site/`:
  - the showcase at the root, built with `VITE_STATIC_SITE=pages`: the static variants only, no network, cache or start-up controls; the lab runs in the browser, with an approximate CPU slowdown and the tab's own recording;
  - each variant under its prefix, with its SPA entry copied to `/{prefix}/{journey}/index.html`, where the CloudFront Function would have served it;
  - the mock API as JSON files, in the AWS layout, named by `<meta name="prerender-pay:api">` in every checkout page. The SPAs' API client reads it; without it, the routes stay dynamic.
- `scripts/preview-pages.ts` (`pnpm run pages:preview`) serves `_site/` as Pages does: no rewrites, query ignored, 301 to a folder's trailing slash.
- `.github/workflows/pages.yml` deploys it on every push to `main`. The SSR variants, the network profiles and the lab stay local.
- Commit: `Add a static GitHub Pages demo of the showcase and the four static variants`.

## Stretch goals (only after M11)

- Hydrate vs replace toggle in both SSG projects.
- A per-market tree-shaken SPA as a seventh variant.
- Lighthouse CI budgets.
