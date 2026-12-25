# Findings: SPA vs SSG wrapper vs SSR, measured

**Prerendering an existing SPA moves paint, not readiness.** Both SSG wrappers paint the checkout in about 1.0 s, where the Vue SPA takes 2.0 s and the React SPA 2.8 s. They become usable at about the same moment as their SPA, because the same live calls and the same JavaScript still gate usability.

This page records what the repository measured and how to read it. It stands on its own: every number comes from the committed run in [`projects/showcase/results/2026-12-25T1130.md`](../projects/showcase/results/2026-12-25T1130.md), or from the showcase, and you can reproduce both with the commands at the end.

## The committed run

This run predates the switch to vue-i18n and react-i18next. The same measurement with the libraries is in [What the i18n libraries cost](#what-the-i18n-libraries-cost).

`pnpm run measure` on 25 December 2026:
- **load:** 3 cold runs × 4 pages (one deposit page per market) × 6 variants, so 12 loads per variant;
- **throttling:** 4× CPU slowdown, and slow 4G (150 ms latency, 1.6 Mbps down) through the Chrome DevTools Protocol;
- **environment:** Chromium 161 on an Apple-silicon laptop, with a fresh browser context per run.

It's demo data: directional, from one machine, with no statistical test. P90 is within 16 ms of the median everywhere.

| Variant | LCP (visible) | Ready (usable) | LCP → Ready | JS | Requests |
|---|---|---|---|---|---|
| Vue SPA | 1988 ms | 1956 ms | 0 | 182 KB | 8 |
| Vue SSG wrapper | 984 ms | 1985 ms | 998 ms | 221 KB | 6 |
| Vue SSR (Nuxt) | 1004 ms | 1952 ms | 949 ms | 253 KB | 8 |
| React SPA | 2772 ms | 2734 ms | 0 | 343 KB | 8 |
| React SSG wrapper | 996 ms | 2555 ms | 1559 ms | 340 KB | 6 |
| React SSR (Next.js) | 628 ms | 1398 ms | 770 ms | 177 KB | 10 |

TTFB is 151 ms for every variant under this network. SSR server time is 3 to 5 ms, because the mock API is local.

## What it shows

1. **The gap between visible and usable is the lesson.**
   - In an SPA the form appears already usable, but late (LCP ≈ Ready).
   - In a wrapper it appears early, then becomes usable once the same handshake, API calls and payments resolution finish: about 1.0 s later for Vue, 1.6 s for React.
2. **The wrapper ships fewer requests but no less work.** It makes 6 requests against the SPA's 8, and loads 1 script instead of 3, because the prerender entry bundles the method UI instead of loading it as lazy chunks.
3. **The Vue wrapper's extra JS comes from vite-ssg, not the eager imports.** It ships 221 KB against the SPA's 182 KB. Most of the difference is vite-ssg's router and head manager; the method forms are small.
4. **SSR's Ready depends on how much JS it ships.**
   - Next.js splits this page's client JS to about half the React SPA's (177 KB against 343 KB), so under a 4× CPU slowdown its Ready comes about 1.3 s earlier.
   - Nuxt ships more than the Vue SPA, and its Ready matches the SPA's.
5. **On a fast CPU with high latency, the pattern holds.** In the showcase, with the edge's high-latency profile and no CPU throttling, the SPAs show the form at 248 ms and the wrappers at about 130 ms, with Ready about 235 ms for both. When the host's settings reply is slow (1000 ms), the Vue SPA paints at about 1460 ms and the wrapper at about 230 ms, while Ready stays close: 1442 ms against 1337 ms.
6. **Every combination works.** The showcase measured all 180 frames (3 network profiles × 10 pages × 6 variants, before en-GB and es-ES were added) with no console errors.

## What the i18n libraries cost

The checkout first used a small hand-rolled translator: a dot-path lookup with `{name}` replacement. Every variant now uses a standard library instead: vue-i18n 11.4.23 in the Vue variants, and i18next 27.2.9 with react-i18next 18.0.3 in the React ones. The messages and the text are the same. `pnpm run parity` checks that all six variants show identical text on all 26 pages.

Both runs use the same settings: 5 cold runs × 4 pages (one deposit page per market) per variant, so 20 loads each, with no failures, 4× CPU slowdown and slow 4G. Before: [`2026-12-25T1253.md`](../projects/showcase/results/2026-12-25T1253.md). After: [`2026-12-25T1313.md`](../projects/showcase/results/2026-12-25T1313.md). Medians:

| Variant | JS loaded | LCP (visible) | Ready (usable) | Ready change |
|---|---|---|---|---|
| Vue SPA | 181 → 231 KB | 1972 → 2236 ms | 1948 → 2207 ms | +259 ms (13%) |
| Vue SSG wrapper | 221 → 271 KB | 980 → 984 ms | 1996 → 2261 ms | +265 ms (13%) |
| Vue SSR (Nuxt) | 252 → 302 KB | 1004 → 1008 ms | 1951 → 2200 ms | +249 ms (13%) |
| React SPA | 346 → 400 KB | 2804 → 3072 ms | 2778 → 3051 ms | +273 ms (10%) |
| React SSG wrapper | 342 → 397 KB | 1000 → 1000 ms | 2601 → 2888 ms | +287 ms (11%) |
| React SSR (Next.js) | 175 → 192 KB | 624 → 624 ms | 1419 → 1516 ms | +97 ms (7%) |

The same change in each build's client JS, every file counted:

| Build | Raw | Gzip |
|---|---|---|
| Vue SPA, Vue SSG entry, Nuxt | +50 KB each | +17 KB each |
| React SPA, React SSG entry, Next.js | +55 KB each | +17 KB each |

What it shows:

1. **The cost is bytes, and the bytes are the time.** At 1.6 Mbps, 50 KB takes about 250 ms to download, which is almost exactly what Ready moved.
2. **Paint doesn't move where the HTML decides it.** LCP is unchanged in both SSG wrappers and both SSR apps. The SPAs' LCP moves with Ready, because they reveal the form at Ready.
3. **Next.js moved least because its server compresses.** Through the local edge, Next.js serves gzipped JS, while the static variants and Nuxt are served uncompressed. So the Next.js row pays the gzip cost (+17 KB) and the others the raw cost (+50 to 55 KB). The deployed stack has CloudFront compression on, so production should land closer to the Next.js figure for every variant. The same asymmetry applies to the committed run above: its Next.js JS figures are compressed and the others aren't.
4. **This first version kept vue-i18n's message compiler in the browser**, because the messages arrived as JSON at runtime. The next step removed it.

### Translations bundled as source

The first version fetched the translations from a mock API (`/i18n/{locale}.json`). Each framework now loads them its own recommended way, from files in the app's source:

- **the SPAs** (and so the SSG wrappers): one lazy chunk per locale, `assets/{locale}-{hash}.js`, still inside the start-up `Promise.all`. The Vue messages are precompiled at build time with `@intlify/unplugin-vue-i18n`, so vue-i18n ships without its message compiler.
- **Nuxt**: `@nuxtjs/i18n` 10.6.0, the official module. In the browser it fetches the page's messages from its own route before hydrating.
- **Next.js**: the server component imports the locale's file and passes the messages in the RSC payload, as before.

Same settings again, 5 cold runs × 4 pages, 20 loads per variant with no failures: [`2026-12-25T1406.md`](../projects/showcase/results/2026-12-25T1406.md). Medians, from the old hand-rolled translator (`T1253`), to the libraries with fetched JSON (`T1313`), to now:

| Variant | JS loaded | LCP (visible) | Ready (usable) | Ready, from fetched JSON | Ready, from the hand-rolled translator |
|---|---|---|---|---|---|
| Vue SPA | 181 → 231 → 218 KB | 1972 → 2236 → 2168 ms | 1948 → 2207 → 2127 ms | −80 ms | +179 ms (9%) |
| Vue SSG wrapper | 221 → 271 → 260 KB | 980 → 984 → 984 ms | 1996 → 2261 → 2184 ms | −77 ms | +188 ms (9%) |
| Vue SSR (Nuxt) | 252 → 302 → 348 KB | 1004 → 1008 → 1012 ms | 1951 → 2200 → 2584 ms | +384 ms | +633 ms (32%) |
| React SPA | 346 → 400 → 402 KB | 2804 → 3072 → 3092 ms | 2778 → 3051 → 3059 ms | +8 ms | +281 ms (10%) |
| React SSG wrapper | 342 → 397 → 401 KB | 1000 → 1000 → 1004 ms | 2601 → 2888 → 2888 ms | 0 ms | +287 ms (11%) |
| React SSR (Next.js) | 175 → 192 → 192 KB | 624 → 624 → 628 ms | 1419 → 1516 → 1508 ms | −8 ms | +89 ms (6%) |

What it shows:

1. **Precompiling pays off in Vue.** Dropping the message compiler saves 11 to 13 KB per page, and Ready improves by about 80 ms in the SPA and the SSG wrapper. The per-locale chunk is about 1 KB, so the page still loads only its own locale.
2. **In React, bundling is neutral.** i18next has no compiler to drop, so the lazy chunk simply replaces the JSON fetch: the same round trip, a couple of KB of module wrapper.
3. **`@nuxtjs/i18n` is the expensive part.** It adds 46 KB to the page, and the browser makes one more serial request, for the messages, after the entry JS and before hydrating. Together that's +384 ms to Ready against plain vue-i18n with the messages in the payload. LCP doesn't move, because the HTML is already server-rendered. Deleting the module's optional `i18n/i18n.config.ts` removed another serial round trip, a 0.1 KB chunk of its own (about 150 ms here). This run is without it.
4. **The official module is still the safe default for a Nuxt app.** It handles per-request instances, lazy locale files and SEO for you. When every millisecond to Ready matters and the locale doesn't come from the route, a small plugin with the messages in the payload is faster, at the cost of owning that code. This repo ran that version until `T1313`.

## How to read these numbers

- **Compare within one metric, never across.** LCP and Ready answer different questions: is the form visible, and is it usable?
- **Credit each change only for the metric it moved.** Prerendering moves paint. To move Ready, parallelise or prefetch the start-up chain, or ship less JavaScript.
- **Compare like with like:** the same build, page, network profile and cache state. The showcase runs variants one after another; the measure script gives each cold run a fresh browser context.
- **Report medians and P90s with the run count,** and call results directional unless a real statistical test was done.
- **Throttle CPU as well as network.** CPU dominates on low-end devices. The measure script throttles both. By hand, in Chrome DevTools: Performance → CPU 4× slowdown, and Network → Slow 4G.

## What it means for choosing

| If… | Then… |
|---|---|
| The first screen is predictable per market × locale × journey, and you already have a CDN | An SSG wrapper gets the paint win with no new infrastructure, at the cost of a build per page and a careful handoff |
| The first screen depends on the user or the session | SSR, or keep it in the SPA: a prerender can't know it |
| Readiness, not paint, is the problem | Keep optimising the SPA's chain and bundle: prerendering won't move Ready |

The trade-offs behind these choices are in the [root README](../README.md#the-options-and-where-the-boundary-is). The engineering decisions are in [`DECISIONS.md`](DECISIONS.md).

## Reproduce it

```bash
pnpm install
pnpm start                      # the demo on http://localhost:8080
pnpm run measure                # in another terminal: writes projects/showcase/results/{date}.json and .md
pnpm run parity                 # the same text in all six variants, on all 26 pages
```

Your numbers will differ by machine; the shape shouldn't. If it does, that's a finding worth reporting.
