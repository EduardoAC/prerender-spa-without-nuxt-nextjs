# SPA vs SSG vs SSR, side by side: a showcase that measures all six variants

This is a React + Park UI host app. It embeds the same checkout built six ways (a Vue and a React SPA, an SSG wrapper around each SPA without Nuxt or Next.js, and Nuxt and Next.js SSR), answers their handshake, and measures when each becomes **visible** (LCP) and **usable** (Ready), with medians, P90s and a "what it costs" panel.

**When to use this:** to see the trade-offs instead of reading about them. Pick a market, locale, journey, latency and bandwidth, press Run, and compare. Or run them in the lab with a slow phone's CPU, and compare their filmstrips.

## What you can answer after five minutes

- **Can I use SSG without Nuxt or Next.js?** The two SSG wrappers are visible from the first response, and their SPA source is unchanged.
- **Which is faster, and what does each cost?** The results table has TTFB, FCP, LCP and Ready (median and P90), TBT, INP and CLS medians, requests and bytes by type, SSR server time, and the build facts. The cost panel turns them into the trade-off.
- **Why did LCP improve but time to interactive didn't?** "Visible → usable" is the gap between LCP and Ready. It's large for the SSG wrappers on a slow host or network, because the live calls still gate Ready.
- **How do I serve a prerendered page per market or locale?** Every iframe URL has the production shape (`{market}.localhost/{variant}/v1.2.0/…?locale=…`), and the edge's CloudFront Function picks the file.

## How it works

- **It's the host.** Each checkout runs in an iframe and sends `prerender-pay:hello`. The showcase answers with `prerender-pay:settings`, including `hostStartTime`, after the **host reply delay** you choose ([`src/lib/host.ts`](src/lib/host.ts)). It listens for `prerender-pay:ready` (the live Ready time) and `prerender-pay:metrics` (the numbers). Metrics from an earlier run are ignored by run id.
- **A home page and three experiments.** The home page walks a first-time visitor through the idea, in plain words: why the example is a checkout (customers pay there, it runs inside other apps, one build serves every market), a sketch of one checkout load done three ways (each strategy defined, its start-up steps numbered and named, and when the payment form is seen and when Pay works, in the race's colours, drawn to the shape of the committed `measure` run; [`src/components/showcase/LoadSketch.tsx`](src/components/showcase/LoadSketch.tsx)), the six variants on one grid (Vue and React by SPA, SSG wrapper and SSR) with what each strategy trades in the order the customer lives a load (what they see before the form, when they see it, what they find until Pay works, when Pay works, and who pays), as a card per strategy below laptop width, what each number on the race's cards means for the customer and which strategy moves it ([`MetricGuide.tsx`](src/components/showcase/MetricGuide.tsx)), the build-time vs runtime rule, and the three experiments in the order to try them, each on its own page: the **Side by side race** (`#/race`), the **Lab run** (`#/lab`) and **What it costs** (`#/costs`). The pages are addressed by the URL hash ([`src/lib/route.ts`](src/lib/route.ts)), so they work behind the edge and on GitHub Pages, where nothing rewrites a path to `index.html`. A header on every page links them, and "About this demo" and the footer close every page.
  - The pages share one state. The race and the lab show the same controls (the lab has no cache, host reply, runs or SSG entry: it always loads cold, once, without a host), so a change on one page holds on the other, and the costs page reads the race's results.
  - **The costs page measures too.** **Measure the costs** loads every checkout of the chosen framework alone, one after the other, 3, 5 or 10 times, on the race's page and network with its own cache choice. Each one runs as shipped: the default start-up chain, the SSG variants' prerendered page, and a host that replies at once, so it measures the baseline the costs are weighed on. Its rows replace earlier runs loaded alone. While it runs, the checkout being loaded shows beside the settings, because a browser only measures a frame it paints, and it's hidden again once the run is done: its numbers go to the cost cards, not to a card of their own. A line above the cards says what their numbers come from: how many runs, loaded alone or raced, and on which network. Every page stays mounted and only the current one is shown, so the race keeps its loaded checkouts and the lab its filmstrips while you look elsewhere.
  - While a race or a lab run is in progress, the header's links don't navigate: leaving the race hides its frames, and a hidden frame doesn't paint.
- **Side by side is a race.** The race page shows the selected variants as a Vue row over a React row, one column per strategy (SPA, SSG wrapper, SSR), and the runner ([`src/lib/runner.ts`](src/lib/runner.ts)) starts them all at the same moment, N rounds. You watch each one reach FCP, LCP and Ready against the others, and against its counterpart in the other framework.
  - They share your CPU and the downlink while they load, so their numbers are higher than each would get alone, and the lighter variants feel it least. Their results are marked **concurrent** (`order: "concurrent"` in the export, `· concurrent` in the tables) and get their own rows, never mixed with runs loaded alone. Compare concurrent rows with each other.
- **What this run means for the customer.** Under the race, the medians are written out per framework ([`src/lib/verdict.ts`](src/lib/verdict.ts), [`VerdictPanel.tsx`](src/components/showcase/VerdictPanel.tsx)): which checkout showed the payment form first and which let the customer pay first, with how far behind the others were; what the SSG wrapper and SSR traded against their SPA ("shows the form 556 ms sooner, and Pay works 48 ms later"); how long each form sat on screen before it worked; and what SSR's first byte cost against a static page. A difference no bigger than either row's spread (P90 − median) reads as "at about the same time", the same rule as `pnpm run compare`. Each variant is judged on one row: its own entry, not the SPA fallback; runs loaded alone before raced ones; the shipped chain before an opt-in one. Notes say when the rows were raced, ran an opt-in chain, or reported no LCP. The costs page shows the same summary for the runs its cards read. Under it, the same guide to the numbers as on the home page.
- **One at a time.** Select a single variant and it loads alone, so nothing competes for the CPU and network. For headline medians, do that or use `pnpm run measure`. The cost panel reads the runs loaded alone when there are any, and the concurrent ones otherwise.
- **The whole checkout, at full size, and nothing moves.** Each frame is as tall as the longest checkout at its column width, the `raceFrame` size tokens in [`panda.config.ts`](panda.config.ts): 52rem below `md`, 62rem at `md` (three narrow columns), 52rem at `lg`, 48rem from `xl`. Nothing is scaled or cut off. A card's height is fixed before anything loads: its number cards and its timeline are always there ("…" until measured). The status sits on the title line, and the description is one line. Nothing shifts while the checkouts render.
- **Web Vitals, rated.** Each card has a number card per metric: TTFB, FCP, LCP and Ready, then TBT, INP, CLS and the LCP → Ready gap ([`MetricTiles.tsx`](src/components/showcase/MetricTiles.tsx)). Each is coloured by the Web Vitals thresholds ([`src/lib/vitals.ts`](src/lib/vitals.ts)): green good, amber needs improvement, red poor. Hover one for what it measures and its thresholds, so colour isn't the only cue. Ready is this demo's own mark, when the form is usable, and has no threshold, nor does the gap.
  - **TBT** (Total Blocking Time, FCP to Ready) is a lab metric, from the checkout's long tasks. On a fast machine it's often 0; it tells most in the lab, with the CPU slowed down.
  - **INP** (Interaction to Next Paint) appears once you interact with a checkout, and **CLS** updates if the page moves later. The checkouts load the `web-vitals` library only after they've sent their metrics, so it never counts in them, and post the values in `prerender-pay:vitals` messages ([contract](src/contract/metrics.ts)).
  - The thresholds are Google's, applied to the 75th percentile of real visits. Here they rate one load, or a median: a guide, not a field verdict.
- **A timeline per load.** Under the numbers, a bar from 0 ms to Ready ([`Timeline.tsx`](src/components/showcase/Timeline.tsx), [`src/lib/timeline.ts`](src/lib/timeline.ts)): the serial start-up steps as segments (waiting for the first byte, then `config`, `session` and `catalog`, then rendering until Ready), ticks for TTFB, LCP and Ready, and the LCP → Ready gap marked and labelled. Hover a segment for its times. A server-rendered page fetches its session and catalogue on the server, so it shows the first byte, `config` and Ready only.
- **Timelines on one scale.** Below the race, every result row's median load is stacked on one time scale, the slowest median Ready, with its rated medians under it. It makes the gap easy to compare: the SSG wrapper paints at once and then waits for its data, the SPA paints when it's ready.
- **The React row can miss its paint.** Two full-height rows don't fit in most windows. The race starts scrolled to the top of the Vue row, so the React row's checkouts begin below the fold, and Chrome doesn't paint cross-origin frames that are wholly off screen. Their LCP can read "n/a" and their timings can be late until you scroll. Below Panda's `md` (768 px wide) the cards stack, with the same effect. For numbers you can rely on, select one framework, or one variant.
- **Latency, bandwidth and cache mode** are set on the edge server (`POST /__edge/session`), because cookies set on `localhost` don't reach the `{market}.localhost` iframes. So they work in any browser, with no DevTools.
  - **Latency** is a profile (`none`, `low-latency`, `high-latency`) or **Custom**: your own round trips to the CDN edge (static files, SSR assets), to the origin (API calls, SSR documents), and from the SSR server to the API. "Each request" shows what the run pays.
  - **Bandwidth** limits one downlink that every checkout response shares, as on a real connection ([edge README](../edge/README.md)).
  - Each card shows its **TTFB** once measured, so you can see a server-rendered document pay the origin's round trip.
  - **Simulate a slow phone** is a preset over these controls: it picks the high-latency profile, slow 4G, and a 4× CPU slowdown for the lab. Switch it off and the controls go back to what they were. A page can't slow your CPU, so in-browser runs get the network part; the lab gets all of it. The other controls work as before, and changing one by hand turns the preset off. On the static GitHub Pages build there's no edge, so it isn't shown.
  - **Your device** shows the CPU cores and memory the browser reports. A page can't slow your CPU or limit its memory, so in-browser runs use your device as it is. Cold mode makes the edge answer with `Cache-Control: no-store`. Files the browser cached during earlier warm runs can still come from its memory cache; for strictly cold numbers, use `pnpm run measure`, which starts a fresh browser context for every run.
- **The host's per-market flag.** In production the host chooses the entry per market. The "SSG entry" control is that flag: "SPA fallback" adds `?entry=spa`, the edge serves the SSG project's SPA entry, and its runs get their own row ("· SPA entry"). The SPA is always deployed next to the prerendered pages, as the fallback.
- **The start-up chain.** "Start-up chain" adds `?startup=serial` or `?startup=fixed` to the SPA and SSG frames: the chain with remote flags and config awaited one after the other, or the same calls shortened ([contract](src/contract/startup.ts), [Vue SPA](../vue-spa#opt-in-start-up-scenarios-the-chain-before-and-after-shortening-it)). Each scenario gets its own row ("· serial chain"). The SSR variants ignore it. The lab uses the same choice.
  - **Flags service** (shown with either scenario) makes the flags service answer after 1 s or 3 s instead of its usual 120 ms, on the edge, through the session. It shows the tail: the serial chain waits for it before anything else, the fixed chain renders with its local flags and lets the late answer arrive in the background. The run's network label says `flags 3000 ms`.
- **Build facts** come from each variant's `/{variant}/build-report.json`.
- **Export** the raw runs as CSV (one row per run, with `tbt`, `inp` and `cls`) or JSON (runs, summaries and build reports).
- **Attribution.** Every page ends with an "About this demo" panel and a "Created by" footer, and the home page leads with a "Read the full write-up on eduardoac.dev" call to action. Its head carries `meta author`, `rel=author` and JSON-LD `SoftwareSourceCode`, all written from [`src/contract/links.json`](src/contract/links.json) at build time ([`scripts/head.ts`](scripts/head.ts)). The six checkouts themselves carry only `<meta name="author">`, so they're measured the same way.

### CPU throttling: the lab

A page can't throttle the CPU, so the showcase has a **lab**: [`scripts/lab.ts`](scripts/lab.ts), a small local server that `pnpm start` runs on `http://localhost:8090` (or on its own: `pnpm -C projects/showcase run lab`). On the **Lab run** page, press **Run in the lab** and, for each selected variant, it:
- sets the edge session from the controls (latency, bandwidth), with a cold cache;
- opens a fresh Playwright Chromium context, 412 × 915 like a phone, and slows its CPU (1×, 2×, 4× or 6×) through the Chrome DevTools Protocol;
- films the load with the CDP screencast until just after Ready.

The showcase shows one filmstrip per variant, on one time axis so they line up, with each frame marked visible (LCP) or usable (Ready). It's one load per variant: for medians, use `pnpm run measure`. The lab answers pages on `localhost` only, and loads only known variants' pages on the edge, so nothing in a request becomes a URL. It needs Playwright's Chromium (`pnpm -C projects/showcase exec playwright install chromium`); the showcase says so if it's missing.

Without the lab, Chrome DevTools → Performance → CPU 4× slowdown, set before you press Run, does the same for in-browser runs.

### The lab in your browser, on GitHub Pages

Pages runs no code, so there's no lab server there. The **Lab run** page does the same run in the visitor's tab instead ([`src/lib/browser-lab.ts`](src/lib/browser-lab.ts)), drawing the same filmstrips, one load per variant:
- **A slower CPU, approximately** ([`src/lib/cpu-slowdown.ts`](src/lib/cpu-slowdown.ts)). On Pages the checkouts load from the showcase's own origin, so the browser runs them on the showcase's main thread. While a checkout loads, the showcase takes a share of that thread: every millisecond something else ran on it since the showcase's last turn costs `rate − 1` more milliseconds of busy-waiting. It takes a turn every millisecond (`scheduler.postTask`, ahead of normal tasks) and before every frame is painted, so a paint can't jump ahead. JavaScript, style, layout and paint take about `rate` times longer; network and the compositor aren't slowed, as with Chrome's own throttling. Measured against Chrome's 4× and 6× CPU throttling (three runs each, on a fast machine), Ready came within about 10% for the SPAs and about 25–30% early for the SSG wrappers, whose HTML parsing runs ahead of the slowdown's turns. The page says it's approximate. It does nothing to a checkout on another origin, so it isn't used behind the local edge, where each checkout has its own subdomain and the real lab does the work.
- **Filming, if the visitor allows it** ([`src/lib/film.ts`](src/lib/film.ts)). A page can't use the DevTools screencast, but it can record its own tab: the browser asks to share this tab, and the recording is cropped to the checkout's frame (Region Capture, Chrome and Edge). Each new frame of the recording is drawn at the local lab's size, 206 × 458, from a 412 × 915 checkout drawn at half size, and kept as a JPEG with its capture time. The checkout is on the same origin, so its navigation start can be read, and the frames are timed from it, as the local lab does. The time spent keeping a frame isn't charged to the checkout. The recording starts a second before the first load and stays on the visitor's machine.
- **Drawn from the page, without a recording** ([`src/lib/snapshots.ts`](src/lib/snapshots.ts)). The visitor says no, the browser can't record a tab or crop it, or the recording keeps no frame of the load: the strip is drawn from the checkout's own DOM instead, so it's never empty. On every animation frame in which the checkout's DOM changed, the page keeps a deep copy of it, which is cheap and, like the recording's work, isn't charged to the checkout. After the load, each copy is drawn with the checkout's CSS in an SVG `<foreignObject>` at 412 × 915 and kept as a 206 × 458 JPEG. Copies from before the checkout's first paint are dropped, since the screen showed nothing yet. It's the same content and layout as the screen, not its pixels, and the page says so: a note above the strips gives the reason, and each strip drawn this way is marked **Drawn from the page**.
- The checkout being loaded is shown beside the controls while the lab runs, because a browser only paints, and so only films and measures, a frame that's on screen. Keep the tab in front until it's done.

### Keep the tab visible

A hidden tab doesn't paint. FCP and LCP are then missing, and React's streamed SSR content may never be revealed. The showcase warns when the tab was hidden during a run. Some embedded browsers (IDE and app preview panes, for example) drop paint timings inside iframes, most often for the frames that paint first, the SSR ones, so their LCP reads "n/a". Use Chrome.

## Reproducible numbers: `pnpm run measure`

The showcase measures in your browser, as it is. For numbers you can reproduce and share, [`scripts/measure.ts`](scripts/measure.ts) loads every variant × page N times in Playwright Chromium:
- it throttles the network and CPU through the Chrome DevTools Protocol (`Network.emulateNetworkConditions`, `Emulation.setCPUThrottlingRate`);
- each cold run gets a fresh browser context, so the browser cache is really empty.

It writes `results/{date}.json` (the settings, the environment, the summaries and every run) and `results/{date}.md` (a table to share). The summaries come from the same module as the showcase's table ([`src/lib/stats.ts`](src/lib/stats.ts)).

Both also show **the start-up chain**: when each variant reached each stage (entry JS running, handshake sent and answered, live calls done, payment methods resolved, hydrated or upgraded, Ready). Each checkout marks its stages with `performance.mark('prerender-pay:{stage}')` and reports them with its metrics, so the gaps show where it waits.

**The committed run** is [`results/2026-12-25T1924.md`](results/2026-12-25T1924.md), with the defaults: 5 cold runs × 4 pages × 6 variants, 4× CPU, slow 4G's bandwidth, the edge's `high-latency` profile (the CDN edge 20 ms away, the origin with the API and the SSR servers 100 ms away), and compression on, as CloudFront applies it. It's demo data, directional, from one machine. What it shows:

- **Prerendering moves paint, not readiness.** The SSG wrappers paint at about 0.22 s against 0.77 s (Vue) and 1.02 s (React) for the SPAs, and become usable within about 50 ms of their SPA.
- **SSR pays the origin on every request.** Its first byte arrives at about 117 ms against 22 ms for every static variant.
- **Readiness follows the bytes on the wire.** Next.js ships 192 KB of client JS against 120 KB for the React SPA and wrapper, and it's usable last. Nuxt ships the most of the Vue variants and is usable last of them.

[`results/2026-12-25T1725.md`](results/2026-12-25T1725.md) is the same run with the files served uncompressed, as the edge did before it compressed: compression alone moved Ready by 0.96 to 1.64 s, everywhere except Next.js, which compresses its own responses. [`results/2026-12-25T1731.md`](results/2026-12-25T1731.md) is that uncompressed run at `low-latency`. The serial and fixed start-up chains aren't in the committed runs yet: `pnpm run measure --startup serial` and `--startup fixed`.

Three earlier runs, with the older latency model (slow 4G's 150 ms on every request), record what the i18n libraries cost: [`results/2026-12-25T1253.md`](results/2026-12-25T1253.md) with the old hand-rolled translator, [`results/2026-12-25T1313.md`](results/2026-12-25T1313.md) with vue-i18n and react-i18next fetching JSON, and [`results/2026-12-25T1406.md`](results/2026-12-25T1406.md) with the translations bundled as source (precompiled chunks in Vue, `@nuxtjs/i18n` in Nuxt). Each is 5 cold runs × 4 pages × 6 variants with the same throttling. Against the hand-rolled translator, the final setup adds 17 to 59 KB of JS per page and 89 to 287 ms to Ready, except in Nuxt, where `@nuxtjs/i18n` adds 96 KB and 633 ms. They leave the prerendered and server-rendered LCP unchanged.

The full write-up of these findings, and how to read them, is in [`docs/FINDINGS.md`](../../docs/FINDINGS.md).

```bash
pnpm start                                        # at the repo root, in one terminal
pnpm run measure                                  # in another: 5 cold runs, 4× CPU, slow 4G bandwidth, high latency, one deposit page per market
pnpm run measure --runs 10 --pages all         # every market × locale × journey
pnpm run measure --cache warm --network none --cpu 1 --variants vue-spa,vue-ssg
pnpm run measure --help
```

| Option | Default | Meaning |
|---|---|---|
| `--runs` | 5 | Measured loads per variant × page |
| `--cpu` | 4 | CPU slowdown (1 = none) |
| `--network` | `slow-4g-bandwidth` | Browser-side throttling: `slow-4g-bandwidth` (1.6 Mbps down, no added latency), `none`, `fast-4g`, or `slow-4g` (Lighthouse's mobile figures: 150 ms RTT, 1.6 Mbps down). The last two add the same latency to every request, so pair them with `--profile none`. |
| `--profile` | `high-latency` | The edge's latency per destination: ~20 ms to the CDN edge, ~100 ms to the origin (`low-latency`: 10 and 20 ms; `none`). It's what lets a prerendered page and a server-rendered one pay different round trips. |
| `--startup` | `default` | The checkouts' start-up chain: `serial` (remote flags, then config, awaited) or `fixed` (the same calls, shortened). The SSR variants ignore it. `pnpm run compare` names it as the change between two runs. |
| `--flags-wait` | — | With `--startup serial` or `fixed`: the flags service's own wait in ms (0–10000) instead of the usual 120, to measure a slow flags service. |
| `--cache` | `cold` | `cold`: a fresh context per run. `warm`: one context per page, primed by a load that isn't recorded. |
| `--pages` | `markets` | `markets` (one deposit page each), `all`, or a list like `pl/pl-PL/deposit,br/pt-BR/withdrawal` |
| `--variants` | all six | A comma-separated list |

The checkouts load top-level, with no host, so they use their default settings immediately. The handshake wait the showcase can add is left out on purpose.

## What changed: `pnpm run compare`

The loop is measure, change one thing, measure again, compare. [`scripts/compare.ts`](scripts/compare.ts) reads two results files and prints, per variant, each median before → after with the change:

```bash
pnpm run measure                                   # before your change
# … change one thing, rebuild (pnpm run build), restart pnpm start …
pnpm run measure                                   # after
pnpm run compare 2026-12-25T1725 2026-12-25T1924   # two run names, or two results/*.json paths
pnpm run compare 2026-12-25T1725 2026-12-25T1924 --out compare.md
```

A timing change no bigger than either run's spread (P90 − median) is marked **≈**: it's within noise, so don't read anything into it. When the two runs used different settings (runs, CPU, network, profile, cache or pages), it says so first, because then your change isn't the only thing that differs.

## Same text in every variant: `pnpm run parity`

[`scripts/parity.ts`](scripts/parity.ts) loads every variant on all 26 pages through the edge, in Playwright Chromium, and waits for Ready. It fails unless:
- all six show the same checkout text for each page;
- `<html lang>` is the page's locale;
- no raw translation key or unfilled `{placeholder}` appears;
- each variant loads translations its framework's way, for the page's locale only: one lazy chunk in the SPAs and SSG wrappers, one request to `@nuxtjs/i18n`'s messages route in Nuxt, and none in Next.js (the messages come in the RSC payload);
- each variant served its own entry;
- nothing is logged as an error or warning.

It prints one line per page, 26 pages × 6 variants = 156 loads. Run it with the demo running (`pnpm start` at the repo root).

## Run it

From the repo root, `pnpm install && pnpm start` builds everything and serves the showcase at **http://localhost:8080**, through the edge server. Each variant loads from `{market}.localhost`.

Opened over HTTPS (**https://localhost**, after `pnpm run setup:domains`, see the [edge README](../edge/README.md#production-host-names-on-your-machine-https)), the showcase loads each variant from its production host instead: `https://checkout.prerender-pay.pl/vue-ssg/v1.2.0/deposit?locale=en-GB`. `pnpm run measure` and `pnpm run parity` stay on `{market}.localhost`, so they need no setup and their numbers stay comparable.

### The static build, for GitHub Pages

Built with `VITE_STATIC_SITE=pages` (the root's `pnpm run pages:build` does it, with `SITE_BASE` set to the site's path), the showcase runs without an edge server:

- it offers the four static variants only, and leaves out the network, cache and start-up controls and the Slow phone preset;
- its **Lab run** runs in the browser, with an approximate CPU slowdown and the tab's own recording, or frames drawn from the checkout's page ([above](#the-lab-in-your-browser-on-github-pages));
- nothing rewrites a request on Pages, so each frame asks for the file the CloudFront Function would have picked: the prerendered page (`/vue-ssg/ssg/pl/pl-PL/deposit/`), or the SPA entry at the page path (`/vue-spa/deposit/`). The market goes in the query (`?market=pl`), because one host serves every market;
- it reads the build reports from the site's own path, and labels each result "GitHub Pages, your own network".

The handshake, the metrics, the results tables and the "what it costs" panel work as they do behind the edge. See the root README, "The static demo on GitHub Pages", for what the site build does and how it's deployed.

On its own:

```bash
pnpm install
pnpm run build          # panda codegen + tsc + vite build → dist/
pnpm run dev            # http://localhost:5180 (the edge must be running on :8080 for the iframes)
pnpm test               # unit tests + checks on the built dist/
pnpm exec playwright install chromium   # once
pnpm run test:browser   # Vitest Browser Mode: the built showcase against a fake edge
```

Inside the monorepo, use `pnpm -C projects/showcase run build` and `pnpm -C projects/showcase test`. Copied out of the repo, it still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - nearest-rank median and P90;
  - per-variant summaries, including the visible → usable gap;
  - the CSV export;
  - the host role: reply delay, `hostStartTime`, stale metrics ignored;
  - the runner's order (one at a time, or every variant of a round started together and tagged concurrent) and timeout;
  - the URL shape;
  - the cost panel, and the sentence that says what its numbers come from;
  - the run's verdict in words: the committed Vue run's sentences, "about the same" within the spread, which row is judged, and the notes;
  - the page routes: the hash names the page, on both builds;
  - the in-browser lab: the slowdown's cost per millisecond and its cap, frames timed from the checkout's navigation start, and the browser's name;
  - links: pending pages resolve to their fallback, UTM parameters, no social networks.
- **Dist** ([`test/dist`](test/dist)): the built head has the author meta, `rel=author`, and JSON-LD with the author as a `Person` whose `sameAs` is the GitHub profile only. The footer and the call to action ship.
- **Browser mode** ([`test/browser`](test/browser)): the built showcase runs against [a fake edge](test/browser/fake-edge.ts) whose checkouts speak the real protocol. The tests check that:
  - the home page sketches the three loads, shows the six variants on one grid with the five trade-off rows in order, explains the eight numbers, and links every experiment, and the header marks the page you're on;
  - the race page has no tabs; side by side puts the Vue variants in a row over the React ones, aligned by strategy, starts with the Vue row on screen, races them, marks every result row concurrent, and writes a verdict per framework with a note that it was raced;
  - SSR server time and build facts reach the table, and the costs page, a page of its own, fills in from the race, which keeps its loaded checkouts meanwhile;
  - the lab page shows its own controls, and the costs page says where its numbers come from before there are any;
  - the costs page shows only the settings its measurement uses, loads each checkout alone in its own frame, leaves the race's cards untouched, and fills in the costs and a verdict with no raced note;
  - the host reply delay delays Ready;
  - the framework filter applies;
  - no card changes size while it loads, and every checkout frame is drawn at its full token height, not scaled;
  - the SSG entry flag asks only the SSG variants for their SPA fallback;
  - the attribution is rendered, with "About this demo" at the bottom of every page.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## Styling

The Park UI components (button, card, badge, segment group, tabs, table, alert and others) are a synced copy of [`react-spa`](../react-spa#styling-park-ui-for-react)'s CLI output, with the same theme and the same Panda CSS 1.12.3 and TypeScript 6.0.3 pins. Layout uses Panda patterns with token values only.

- The "needs improvement" colour is an **amber** palette, Radix Colors' amber scale (MIT), in [`src/tokens/amber.ts`](src/tokens/amber.ts). It's the showcase's own: `src/theme` is a byte copy of the checkouts' theme, which has no amber.
- The timeline bars are a 200-column Panda `Grid`. Their segments start and end on grid lines chosen at runtime, so [`panda.config.ts`](panda.config.ts) generates every `gridColumnStart` and `gridColumnEnd` value with `staticCss`. No value is computed into a style.

## How it compares

The showcase embeds every variant:

- SPAs: [`vue-spa`](../vue-spa), [`react-spa`](../react-spa);
- SSG wrappers: [`vue-ssg`](../vue-ssg), [`react-ssg`](../react-ssg);
- SSR: [`vue-ssr`](../vue-ssr) (Nuxt), [`react-ssr`](../react-ssr) (Next.js).

They're served through [`edge`](../edge), which runs the same CloudFront Function as production.

<!-- links:further-reading -->
## Further reading

- [Read the full write-up on eduardoac.dev](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The conference talk behind this demo](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The talk's event page on guild.host](https://guild.host/presentations/wrapping-your-spa-with-lj89a7)
- [Optimising a payment frontend's critical path](https://eduardoac.dev/speaker/optimising-payment-frontend-critical-path-from-16s-to-under-3s?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:further-reading -->

<!-- links:author -->
## About the author

Created by [Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs). More talks, articles and the full write-up at [eduardoac.dev](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).
<!-- /links:author -->
