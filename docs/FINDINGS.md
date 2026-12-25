# Findings: SPA vs SSG wrapper vs SSR, measured

**Prerendering an existing SPA moves paint, not readiness.** Both SSG wrappers paint the checkout in about 0.75 s, where the Vue SPA takes 1.7 s and the React SPA 2.6 s. They become usable at about the same moment as their SPA, because the same live calls and the same JavaScript still gate usability. Server rendering pays a round trip to the origin on every page, which shows in its first byte, and it's still usable first here when it ships less JavaScript.

This page records what the repository measured and how to read it. It stands on its own: every number comes from the committed runs in [`projects/showcase/results/`](../projects/showcase/results/), or from the showcase, and you can reproduce both with the commands at the end.

## What "cost" means here

The first cost is the customer's: the device time and the serial waits before the checkout appears and becomes usable. That's what these numbers measure. Infrastructure cost is secondary but real (the SPA and the SSG wrapper reuse a CDN; SSR adds a server on every request; SSG adds build time and files), and so is engineering cost (two UI definitions, stubs, the handoff).

## The committed run

`pnpm run measure` on 25 December 2026, with its defaults ([`2026-12-25T1725.md`](../projects/showcase/results/2026-12-25T1725.md)):
- **load:** 5 cold runs × 4 pages (one deposit page per market) × 6 variants, so 20 loads per variant, with no failures;
- **latency:** the edge's `high-latency` profile. Static files come from a CDN edge about 20 ms away; the API and the SSR servers sit at an origin about 100 ms away, and the SSR servers call the API within that region (about 5 ms);
- **bandwidth and CPU:** slow 4G's bandwidth (1.6 Mbps down) and a 4× CPU slowdown, through the Chrome DevTools Protocol;
- **environment:** Chromium 159 on an Apple-silicon laptop, with a fresh browser context per run.

It's demo data: directional, from one machine, with no statistical test. P90 is within 50 ms of the median everywhere.

| Variant | TTFB | LCP (visible) | Ready (usable) | LCP → Ready | JS | Requests |
|---|---|---|---|---|---|---|
| Vue SPA | 22 ms | 1728 ms | 1701 ms | 0 | 219 KB | 8 |
| Vue SSG wrapper | 22 ms | 732 ms | 1893 ms | 1156 ms | 260 KB | 6 |
| Vue SSR (Nuxt) | 113 ms | 848 ms | 2377 ms | 1526 ms | 349 KB | 9 |
| React SPA | 22 ms | 2632 ms | 2609 ms | 0 | 403 KB | 8 |
| React SSG wrapper | 22 ms | 752 ms | 2586 ms | 1828 ms | 401 KB | 6 |
| React SSR (Next.js) | 116 ms | 528 ms | 1368 ms | 840 ms | 192 KB | 10 |

SSR server time is 11 to 13 ms: the server's two API calls within the region and the render.

The same run at `low-latency` (the origin 20 ms away, the edge 10 ms: [`2026-12-25T1731.md`](../projects/showcase/results/2026-12-25T1731.md)) shows where the latency lands:

| Variant | LCP, low → high latency | Ready, low → high latency |
|---|---|---|
| Vue SPA | 1636 → 1728 ms (+92) | 1607 → 1701 ms (+94) |
| Vue SSG wrapper | 724 → 732 ms (+8) | 1814 → 1893 ms (+79) |
| Vue SSR (Nuxt) | 776 → 848 ms (+72) | 2230 → 2377 ms (+147) |
| React SPA | 2580 → 2632 ms (+52) | 2554 → 2609 ms (+55) |
| React SSG wrapper | 748 → 752 ms (+4) | 2525 → 2586 ms (+61) |
| React SSR (Next.js) | 460 → 528 ms (+68) | 1318 → 1368 ms (+50) |

## What it shows

1. **The gap between visible and usable is the lesson.**
   - In an SPA the form appears already usable, but late (LCP ≈ Ready).
   - In a wrapper it appears early, then becomes usable once the same handshake, API calls and payments resolution finish: about 1.2 s later for Vue, 1.8 s for React.
   - The Vue wrapper is usable about 190 ms after the Vue SPA. It ships 41 KB more JS (vite-ssg's router and head manager) and runs the client upgrade before mounting. The React wrapper is usable at the same moment as its SPA.
2. **Latency lands where each strategy serialises.** Moving the origin from 20 to 100 ms barely touches the wrappers' paint (+4 to 8 ms): their HTML comes from the edge. It moves SSR's paint by about 70 ms, because its document comes from the origin. It moves the SPAs' paint by 50 to 90 ms, because they wait for API calls before they show the form. Ready moves for every variant, because every variant makes the same live calls.
3. **SSR pays the origin on every request.** Its first byte arrives at 113 to 116 ms against 22 ms for every static variant: the round trip to the origin, the server's API calls and the render, for every page view, with a server to run and scale. A static page pays only the trip to the nearest CDN edge.
4. **Readiness follows the JavaScript, whatever the strategy.** Next.js is still usable first, at 1368 ms, because it ships 192 KB of client JS against about 400 KB for the React SPA and wrapper, and under a 4× CPU slowdown parsing and running JavaScript dominates. Nuxt ships more than the Vue SPA (349 against 219 KB) and is usable last of the Vue variants. Shipping less JavaScript is the lever for Ready; the rendering strategy is the lever for paint.
5. **The wrapper ships fewer requests but no less work.** It makes 6 requests against the SPA's 8, because the prerender entry bundles the method UI instead of loading it as lazy chunks.
6. **On a fast CPU with high latency, the pattern holds.** In the showcase, with no CPU throttling, the wrappers show the form well before the SPAs while Ready stays close. When the host's settings reply is slow (1000 ms), the Vue SPA paints at about 1460 ms and the wrapper at about 230 ms, while Ready stays close: 1442 ms against 1337 ms. (Measured with the earlier latency model, which added the same round trip to every request.)
7. **Every combination works.** The showcase measured all 180 frames (3 network profiles × 10 pages × 6 variants, before en-GB and es-ES were added) with no console errors, and `pnpm run parity` checks the 26 pages × 6 variants of today.

## What the i18n libraries cost

The checkout first used a small hand-rolled translator: a dot-path lookup with `{name}` replacement. Every variant now uses a standard library instead: vue-i18n 11.4.23 in the Vue variants, and i18next 27.2.9 with react-i18next 18.0.3 in the React ones. The messages and the text are the same. `pnpm run parity` checks that all six variants show identical text on all 26 pages.

Both runs use the same settings: 5 cold runs × 4 pages (one deposit page per market) per variant, so 20 loads each, with no failures, 4× CPU slowdown and slow 4G. They predate the per-destination latency model: slow 4G added the same 150 ms to every request. Compare them with each other, not with the committed run above. Before: [`2026-12-25T1253.md`](../projects/showcase/results/2026-12-25T1253.md). After: [`2026-12-25T1313.md`](../projects/showcase/results/2026-12-25T1313.md). Medians:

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
pnpm run measure                # in another terminal: the committed run's settings; writes projects/showcase/results/{date}.json and .md
pnpm run measure --profile low-latency   # the same with the origin 20 ms away
pnpm run parity                 # the same text in all six variants, on all 26 pages
```

Your numbers will differ by machine; the shape shouldn't. If it does, that's a finding worth reporting.
