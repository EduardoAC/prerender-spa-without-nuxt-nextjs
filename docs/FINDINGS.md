# Findings: SPA vs SSG wrapper vs SSR, measured

**Prerendering an existing SPA moves paint, not readiness.** Both SSG wrappers paint the checkout in about 0.22 s, where the Vue SPA takes 0.77 s and the React SPA 1.02 s. They become usable within about 50 ms of their SPA, because the same live calls and the same JavaScript still gate usability. Server rendering pays a round trip to the origin on every page, which shows in its first byte. Readiness follows the bytes on the wire: turning on the compression every CDN applies moved Ready by 0.96 to 1.64 s, more than any other change measured here.

This page records what the repository measured and how to read it. It stands on its own: every number comes from the committed runs in [`projects/showcase/results/`](../projects/showcase/results/), or from the showcase, and you can reproduce both with the commands at the end.

## What "cost" means here

The first cost is the customer's: the device time and the serial waits before the checkout appears and becomes usable. That's what these numbers measure. Infrastructure cost is secondary but real (the SPA and the SSG wrapper reuse a CDN; SSR adds a server on every request; SSG adds build time and files), and so is engineering cost (two UI definitions, stubs, the handoff).

## The committed run

`pnpm run measure` on 25 December 2026, with its defaults ([`2026-12-25T1924.md`](../projects/showcase/results/2026-12-25T1924.md)):
- **load:** 5 cold runs × 4 pages (one deposit page per market) × 6 variants, so 20 loads per variant, with no failures;
- **latency:** the edge's `high-latency` profile. Static files come from a CDN edge about 20 ms away; the API and the SSR servers sit at an origin about 100 ms away, and the SSR servers call the API within that region (about 5 ms);
- **compression:** on, as CloudFront applies it with `compress: true` (brotli, or the SSR server's own gzip: see the [edge README](../projects/edge/README.md));
- **bandwidth and CPU:** slow 4G's bandwidth (1.6 Mbps down) and a 4× CPU slowdown, through the Chrome DevTools Protocol;
- **environment:** Chromium 159 on an Apple-silicon laptop, with a fresh browser context per run.

It's demo data: directional, from one machine, with no statistical test. P90 is within 100 ms of the median everywhere, and within 70 ms for every static variant.

| Variant | TTFB | FCP (first paint) | LCP (visible) | Ready (usable) | LCP → Ready | JS, on the wire | Requests |
|---|---|---|---|---|---|---|---|
| Vue SPA | 22 ms | 552 ms (skeleton) | 772 ms | 744 ms | 0 | 75 KB | 8 |
| Vue SSG wrapper | 22 ms | 216 ms | 216 ms | 792 ms | 571 ms | 88 KB | 6 |
| Vue SSR (Nuxt) | 119 ms | 324 ms | 324 ms | 994 ms | 672 ms | 118 KB | 9 |
| React SPA | 22 ms | 804 ms (skeleton) | 1016 ms | 987 ms | 0 | 120 KB | 8 |
| React SSG wrapper | 22 ms | 220 ms | 220 ms | 949 ms | 724 ms | 119 KB | 6 |
| React SSR (Next.js) | 116 ms | 532 ms | 532 ms | 1390 ms | 845 ms | 192 KB | 10 |

The SPAs' LCP lands about 30 ms after Ready: Ready is marked when the default form mounts and the skeleton is removed, and the browser paints that frame just after. Read their LCP and Ready as the same moment.

### What it means for the customer

- **Before the form:** the SPA customer looks at a blank frame, then a skeleton from 0.55 s (Vue) or 0.8 s (React). The SSG and SSR customers look at a blank frame until the page itself arrives.
- **Seeing the form:** the SSG wrapper shows it at about 0.22 s with either framework, 0.55 to 0.8 s before its SPA. SSR shows it at 0.32 s (Nuxt) and 0.53 s (Next.js), after its server's round trip.
- **The wait the customer can see:** the SSG wrapper's form sits on screen, disabled, for 0.57 s (Vue) or 0.72 s (React) before Pay works; SSR's, unresponsive until hydrated, for 0.67 s or 0.85 s. The SPA has no such wait: its form appears already working.
- **Paying:** the SPA and its wrapper are within about 50 ms of each other. SSR is last, 0.25 s (Nuxt) and 0.4 s (Next.js) after its SPA.

SSR server time is 14 to 15 ms: the server's two API calls within the region and the render.

### What compression changed

The previous committed run ([`2026-12-25T1725.md`](../projects/showcase/results/2026-12-25T1725.md)) had the same settings, but the local edge served every file uncompressed, which no production CDN does. Next.js compresses its own responses, so it was the only variant already compressed, and it's the control: its numbers didn't move.

| Variant | JS on the wire | LCP | Ready |
|---|---|---|---|
| Vue SPA | 219 → 75 KB | 1728 → 772 ms (−956) | 1701 → 744 ms (−957) |
| Vue SSG wrapper | 260 → 88 KB | 732 → 216 ms (−516) | 1893 → 792 ms (−1101) |
| Vue SSR (Nuxt) | 349 → 118 KB | 848 → 324 ms (−524) | 2377 → 994 ms (−1383) |
| React SPA | 403 → 120 KB | 2632 → 1016 ms (−1616) | 2609 → 987 ms (−1622) |
| React SSG wrapper | 401 → 119 KB | 752 → 220 ms (−532) | 2586 → 949 ms (−1637) |
| React SSR (Next.js), already compressed | 192 → 192 KB | 528 → 532 ms (+4) | 1368 → 1390 ms (+22) |

The earlier conclusion that Next.js is usable first because it ships less JavaScript came from that difference: it was the only variant whose bytes were compressed.

### Latency, measured with compression off

The uncompressed run at `low-latency` (the origin 20 ms away, the edge 10 ms: [`2026-12-25T1731.md`](../projects/showcase/results/2026-12-25T1731.md)), against `1725` at high latency, shows where the latency lands. It hasn't been repeated with compression on yet (`pnpm run measure --profile low-latency`). The latency a stage pays doesn't depend on the bytes, so the pattern should hold, but the totals around it are the uncompressed ones:

| Variant | LCP, low → high latency | Ready, low → high latency |
|---|---|---|
| Vue SPA | 1636 → 1728 ms (+92) | 1607 → 1701 ms (+94) |
| Vue SSG wrapper | 724 → 732 ms (+8) | 1814 → 1893 ms (+79) |
| Vue SSR (Nuxt) | 776 → 848 ms (+72) | 2230 → 2377 ms (+147) |
| React SPA | 2580 → 2632 ms (+52) | 2554 → 2609 ms (+55) |
| React SSG wrapper | 748 → 752 ms (+4) | 2525 → 2586 ms (+61) |
| React SSR (Next.js) | 460 → 528 ms (+68) | 1318 → 1368 ms (+50) |

### Not measured yet: the serial and fixed start-up chains

The checkouts' opt-in start-up scenarios (`?startup=serial`: remote flags, then remote config, awaited before the live calls; `?startup=fixed`: the same calls, shortened) and a slow flags service (`--flags-wait`) aren't in the committed runs yet. Measure them with:

```bash
pnpm run measure --startup serial
pnpm run measure --startup fixed
pnpm run measure --startup serial --flags-wait 3000
pnpm run compare <serial run> <fixed run>
```

## What it shows

1. **The gap between visible and usable is the lesson.**
   - In an SPA the form appears already usable, but late (LCP ≈ Ready).
   - In a wrapper it appears early, then becomes usable once the same handshake, API calls and payments resolution finish: about 0.57 s later for Vue, 0.72 s for React.
   - The Vue wrapper is usable about 50 ms after the Vue SPA. Its entry script is 13 KB bigger on the wire (vite-ssg's router and head manager), so it starts running about 90 ms later; the upgrade itself adds a few milliseconds before the live calls, and from there its chain is shorter than the SPA's, which still has a skeleton and the translations to install. The React wrapper is usable about 40 ms before its SPA.
2. **Latency lands where each strategy serialises** (the uncompressed pair above). Moving the origin from 20 to 100 ms barely touches the wrappers' paint (+4 to 8 ms): their HTML comes from the edge. It moves SSR's paint by about 70 ms, because its document comes from the origin. It moves the SPAs' paint by 50 to 90 ms, because they wait for API calls before they show the form. Ready moves for every variant, because every variant makes the same live calls. Only the stages that wait on the network move: the handshake, the translations and the payments resolution cost no network, so latency doesn't touch them.
3. **SSR pays the origin on every request.** Its first byte arrives at 116 to 119 ms against 22 ms for every static variant: the round trip to the origin, the server's API calls and the render, for every page view, with a server to run and scale. A static page pays only the trip to the nearest CDN edge.
4. **Readiness follows the bytes on the wire, whatever the strategy.** With compression on everywhere, Next.js is usable last, at 1390 ms: it ships 192 KB of client JS against 120 KB for the React SPA and wrapper, and its entry script starts running about 450 ms later than theirs. Nuxt ships 118 KB against the Vue SPA's 75 KB and is usable last of the Vue variants. Shipping fewer bytes is the lever for Ready, and compression is the cheapest way to ship fewer; the rendering strategy is the lever for paint.
5. **The wrapper ships fewer requests but no less work.** It makes 6 requests against the SPA's 8, because the prerender entry bundles the method UI instead of loading it as lazy chunks.
6. **On a fast CPU with high latency, the pattern holds.** In the showcase, with no CPU throttling, the wrappers show the form well before the SPAs while Ready stays close. When the host's settings reply is slow (1000 ms), the Vue SPA paints at about 1460 ms and the wrapper at about 230 ms, while Ready stays close: 1442 ms against 1337 ms. (Measured with the earlier latency model, which added the same round trip to every request, and without compression.)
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
- **Credit each change only for the metric it moved.** Prerendering moves paint. To move Ready, ship fewer bytes (compression moved it by about a second here), and shorten the start-up chain: parallelise or prefetch the steps that wait for each other. `?startup=serial` against `?startup=fixed` lets you measure the second.
- **Compare like with like:** the same build, page, network profile and cache state. The showcase's race marks its runs concurrent and keeps them apart, and a single selected variant loads alone; the measure script gives each cold run a fresh browser context.
- **Report medians and P90s with the run count,** and call results directional unless a real statistical test was done.
- **Throttle CPU as well as network.** CPU dominates on low-end devices. The measure script throttles both. By hand, in Chrome DevTools: Performance → CPU 4× slowdown, and Network → Slow 4G.

## What it means for choosing

| If… | Then… |
|---|---|
| The first screen is predictable per market × locale × journey, and you already have a CDN | An SSG wrapper gets the paint win with no new infrastructure, at the cost of a build per page and a careful handoff |
| The first screen depends on the user or the session | SSR, or keep it in the SPA: a prerender can't know it |
| Readiness, not paint, is the problem | Check the bytes first (compression, then bundle size), then shorten the SPA's start-up chain: prerendering won't move Ready |

The trade-offs behind these choices are in the [root README](../README.md#the-options-and-where-the-boundary-is). The engineering decisions are in [`DECISIONS.md`](DECISIONS.md).

## Reproduce it

```bash
pnpm install
pnpm start                      # the demo on http://localhost:8080
pnpm run measure                # in another terminal: the committed run's settings; writes projects/showcase/results/{date}.json and .md
pnpm run measure --profile low-latency   # the same with the origin 20 ms away
pnpm run measure --startup serial        # the opt-in serial start-up chain; --startup fixed for the shortened one
pnpm run parity                 # the same text in all six variants, on all 26 pages
```

Your numbers will differ by machine; the shape shouldn't. If it does, that's a finding worth reporting.
