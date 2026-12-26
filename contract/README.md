# Shared contracts

The canonical copy of everything the projects share. Each project keeps its **own copy** of what it needs (in `src/contract/`, `fixtures/`, `src/translations/` or `src/edge/`), so it stays self-contained. [`scripts/check-sync.ts`](../scripts/check-sync.ts) fails if any copy differs from this folder. Run `node scripts/check-sync.ts --fix` after editing a file here.

| File | What it is | Copied into |
|---|---|---|
| `fixtures/markets.json` | Markets, locales, currencies and payment methods per journey (default first). Routes, the edge allow-list and the fixtures all come from it. | every variant as `src/contract/markets.json` |
| `translations/{locale}.json` | Copy for the checkout, one file per locale, read by vue-i18n and i18next ([rules](#translation-files)) | `src/translations/` of the SPAs (so the SSG wrappers) and Next.js, `i18n/locales/` of Nuxt, and the showcase's parity check |
| `fixtures/player/{market}.json` | The demo player: name, balance, currency, saved bank account (or `null`) | `fixtures/` of the edge, variants and infra |
| `fixtures/eligibility/{market}-{journey}.json` | Which methods the player may use, with limits | as above |
| `fixtures/flags.json`, `fixtures/config/{market}.json` | The remote feature flags and config that the opt-in `?startup=serial` and `?startup=fixed` scenarios fetch (see `startup.ts`) | `fixtures/` of the edge and of every project with a mock API |
| `page-model.ts` | Host + query → `{ market, locale, journey, version }`: normalise → split → validate → canonical path and file | every app |
| `handshake.ts` | The host handshake over `postMessage` | every app |
| `metrics.ts` | The Ready signal and the metrics collector: TTFB, FCP, LCP, Ready, TBT and CLS in one message, then INP and CLS from `web-vitals`, loaded after it | every app |
| `startup.ts` | The opt-in start-up scenarios (`?startup=serial` or `fixed`): the calls they add and the server waits the edge applies | the SPAs (so the SSG wrappers), the edge and the showcase |
| `edge/cloudfront-function.js` | The CloudFront Function (viewer request) that maps a request to its prerendered file | edge, SSG projects, infra |
| `links.json` | Every link back to the author, with pending pages and their fallbacks | every project |

## Markets, locales and journeys

| Market | Locales | Currency | Deposit methods (default first) | Withdrawal methods |
|---|---|---|---|---|
| `br` | `pt-BR`, `en-GB`, `es-ES` | BRL | instant-transfer, card | instant-transfer |
| `pl` | `pl-PL`, `en-GB`, `es-ES` | PLN | instant-transfer, card, e-wallet | bank-transfer |
| `ro` | `ro-RO`, `en-GB`, `es-ES` | RON | card, e-wallet | bank-transfer |
| `gr` | `el-GR`, `en-GR`, `en-GB`, `es-ES` | EUR | card, bank-transfer | bank-transfer |

13 market × locale pairs × 2 journeys = **26 prerendered pages** per SSG project. English (`en-GB`) and Spanish (`es-ES`) are offered in every market, after its own language. Everything here is fictional: the brand is **Prerender Pay**, and payment methods are generic.

## Translation files

`translations/{locale}.json` holds one file for each locale in `markets.json`. They're source, not data: every app bundles them, so a page's text always comes from the same build as its code. The same file feeds vue-i18n in the Vue variants and i18next in the React ones, so it uses only what both read the same way:
- nested keys, each segment without `.` or `:`;
- string values, never empty;
- `{name}` placeholders, with the same set for a key in every locale;
- no `@` and no `|`: vue-i18n reads them as linked messages and plural forms, and i18next doesn't.

[`scripts/check-i18n.ts`](../scripts/check-i18n.ts) enforces these rules and that every locale has the same keys. It runs in `pnpm run check` and in CI.

## URL shape and edge resolution

```
Production:  https://checkout.prerender-pay.pl/deposit?locale=pl-PL            (…/v1.2.0/deposit pins a release)
Local:       http://pl.localhost:8080/vue-ssg/deposit?locale=pl-PL      (no setup)
             https://checkout.prerender-pay.pl/vue-ssg/deposit?locale=pl-PL  (pnpm run setup:domains)
```

1. **Market** from the host: `checkout.<brand>.{tld}` with `pl`, `ro`, `gr`, `com.br` → `br` in production; `{market}.localhost` locally; `?market=` only as a demo fallback for CloudFront default domains.
2. **Locale** from `locale`, which must belong to the market. Input is normalised (`PL-pl` → `pl-PL`).
3. **Page** from the last path segment: `deposit` or `withdrawal`. An optional `v1.2.0` segment before it pins a release; without one, it's the current release.
4. **Rewrite** to `/{prefix}/ssg/{market}/{locale}/{page}/index.html` (`index-v{version}.html` for a pinned release). Any other page path goes to the variant's SPA entry (HTTP 200, not 404). The query string is kept, because the app still reads it.

The browser URL never changes, so every app derives its page model from the URL it shows (`pageFromPath` reads the page and release from the path), not from a router's state.

## Mock API

Served by the edge server locally, uploaded as JSON files by the infra stack, and written as the same JSON files by the GitHub Pages build (`scripts/build-pages.ts`). A static host can't read a query string, so the pages it serves name the files' folder in `<meta name="prerender-pay:api">`, and the API client asks for `{folder}{market}/player.json` and `{folder}{market}/eligibility/{journey}.json` instead.

- `GET /api/{market}/player`
- `GET /api/{market}/eligibility?journey={journey}`

Translations aren't part of the API: see [Translation files](#translation-files).

## Host handshake (`postMessage`)

1. App → host: `{ type: 'prerender-pay:hello', variant, version }`.
2. Host → app: `{ type: 'prerender-pay:settings', settings: { channel, theme, preselectedMethod?, hostStartTime } }`.
3. The app waits up to 10 s. Standalone (`window.parent === window`), it uses defaults at once.
4. Settings can also come in the URL (`channel`, `theme`, `method`). **The URL wins, and it is re-applied after the client upgrade**, which prevents the "ignored settings" handoff bug.

## Ready and metrics

- `{ type: 'prerender-pay:ready' }` is sent **once**, when the default method's form is mounted with live data and handlers attached.
- At Ready + 500 ms (or on `visibilitychange`) the app posts `{ type: 'prerender-pay:metrics', variant, entry, runId, page, metrics }` with TTFB, FCP, LCP, Ready, Ready since the host start time, request counts and bytes by type, HTML and JS size, and the SSR `Server-Timing` render duration where there is one.
- `entry` is `spa`, `ssg` or `ssr`: an SSG project ships its SPA entry too, and the SPA is the fallback, so the host can see which one answered.
- The collector does nothing without `window`, so a build-time render never counts as a visit.
