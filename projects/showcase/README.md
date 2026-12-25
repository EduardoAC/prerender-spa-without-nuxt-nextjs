# SPA vs SSG vs SSR, side by side: a showcase that measures all six variants

This is a React + Park UI host app. It embeds the same checkout built six ways (a Vue and a React SPA, an SSG wrapper around each SPA without Nuxt or Next.js, and Nuxt and Next.js SSR), answers their handshake, and measures when each becomes **visible** (LCP) and **usable** (Ready), with medians, P90s and a "what it costs" panel.

**When to use this:** to see the trade-offs instead of reading about them. Pick a market, locale, journey and network profile, press Run, and compare.

## What you can answer after five minutes

- **Can I use SSG without Nuxt or Next.js?** The two SSG wrappers are visible from the first response, and their SPA source is unchanged.
- **Which is faster, and what does each cost?** The results table has TTFB, FCP, LCP and Ready (median and P90), requests and bytes by type, SSR server time, and the build facts. The cost panel turns them into the trade-off.
- **Why did LCP improve but time to interactive didn't?** "Visible → usable" is the gap between LCP and Ready. It's large for the SSG wrappers on a slow host or network, because the live calls still gate Ready.
- **How do I serve a prerendered page per market or locale?** Every iframe URL has the production shape (`{market}.localhost/{variant}/v1.2.0/…?locale=…`), and the edge's CloudFront Function picks the file.

## How it works

- **It's the host.** Each checkout runs in an iframe and sends `prerender-pay:hello`. The showcase answers with `prerender-pay:settings`, including `hostStartTime`, after the **host reply delay** you choose ([`src/lib/host.ts`](src/lib/host.ts)). It listens for `prerender-pay:ready` (the live "usable" badge) and `prerender-pay:metrics` (the numbers). Metrics from an earlier run are ignored by run id.
- **One at a time.** The runner ([`src/lib/runner.ts`](src/lib/runner.ts)) loads the selected variants one after the other, N times, so they don't compete for the same CPU and network while they're measured. Each frame is scrolled into view before it loads, because Chrome doesn't render off-screen cross-origin frames.
- **Network profile and cache mode** are set on the edge server (`POST /__edge/session`), because cookies set on `localhost` don't reach the `{market}.localhost` iframes. Cold mode makes the edge answer with `Cache-Control: no-store`. Files the browser cached during earlier warm runs can still come from its memory cache; for strictly cold numbers, use `pnpm run measure`, which starts a fresh browser context for every run.
- **The host's per-market flag.** In production the host chooses the entry per market. The "SSG entry" control is that flag: "SPA fallback" adds `?entry=spa`, the edge serves the SSG project's SPA entry, and its runs get their own row ("· SPA entry"). The SPA is always deployed next to the prerendered pages, as the fallback.
- **Presentation mode** (the third tab) shows two variants side by side in large type, with only LCP and Ready. It's made for a projector: the SPA against its SSG wrapper on the high-latency profile.
- **Build facts** come from each variant's `/{variant}/build-report.json`.
- **Export** the raw runs as CSV (one row per run) or JSON (runs, summaries and build reports).
- **Attribution.** The page has a "Created by" footer, an "About this demo" panel, and a "Read the full write-up on eduardoac.dev" call to action. Its head carries `meta author`, `rel=author` and JSON-LD `SoftwareSourceCode`, all written from [`src/contract/links.json`](src/contract/links.json) at build time ([`scripts/head.ts`](scripts/head.ts)). The six checkouts themselves carry only `<meta name="author">`, so they're measured the same way.

### CPU throttling

A page can't throttle the CPU. To see a lower-end device:
- open Chrome DevTools → Performance and pick a 4× CPU slowdown before you press Run;
- or run `pnpm run measure` at the repo root for reproducible numbers with network and CPU throttling.

### Keep the tab visible

A hidden tab doesn't paint. FCP and LCP are then missing, and React's streamed SSR content may never be revealed. The showcase warns when the tab was hidden during a run. Some embedded browsers (for example, IDE preview panes) don't report paint timings inside iframes at all; use Chrome.

## Reproducible numbers: `pnpm run measure`

The showcase measures in your browser, as it is. For numbers you can reproduce and share, [`scripts/measure.ts`](scripts/measure.ts) loads every variant × page N times in Playwright Chromium:
- it throttles the network and CPU through the Chrome DevTools Protocol (`Network.emulateNetworkConditions`, `Emulation.setCPUThrottlingRate`);
- each cold run gets a fresh browser context, so the browser cache is really empty.

It writes `results/{date}.json` (the settings, the environment, the summaries and every run) and `results/{date}.md` (a table to share). The summaries come from the same module as the showcase's table ([`src/lib/stats.ts`](src/lib/stats.ts)).

**A sample run** is committed in [`results/2026-12-25T1130.md`](results/2026-12-25T1130.md): 3 cold runs × 4 pages × 6 variants, 4× CPU, slow 4G, on an Apple-silicon laptop. It's demo data, directional, from one machine. What it shows:

- **Prerendering moves paint, not readiness.** The SSG wrappers paint at about 1.0 s against 2.0 s (Vue) and 2.8 s (React) for the SPAs. Ready stays where the SPA's is (Vue) or a little earlier (React), because the same live calls and the same JS still gate it.
- **SSR's Ready depends on how much JS it ships.** Next.js splits this page's client JS to about half the React SPA's (177 KB against 343 KB), so under 4× CPU and slow 4G its Ready comes about 1.3 s earlier. Nuxt ships more than the Vue SPA, and its Ready matches the SPA's.
- **SSR server time is small here**, 3–5 ms, because the mock API is local. Add a real API's latency to SSR's TTFB.

Three more runs record what the i18n libraries cost: [`results/2026-12-25T1253.md`](results/2026-12-25T1253.md) with the old hand-rolled translator, [`results/2026-12-25T1313.md`](results/2026-12-25T1313.md) with vue-i18n and react-i18next fetching JSON, and [`results/2026-12-25T1406.md`](results/2026-12-25T1406.md) with the translations bundled as source (precompiled chunks in Vue, `@nuxtjs/i18n` in Nuxt). Each is 5 cold runs × 4 pages × 6 variants with the same throttling. Against the hand-rolled translator, the final setup adds 17 to 59 KB of JS per page and 89 to 287 ms to Ready, except in Nuxt, where `@nuxtjs/i18n` adds 96 KB and 633 ms. They leave the prerendered and server-rendered LCP unchanged.

The full write-up of these findings, and how to read them, is in [`docs/FINDINGS.md`](../../docs/FINDINGS.md).

```bash
pnpm start                                        # at the repo root, in one terminal
pnpm run measure                                  # in another: 3 cold runs, 4× CPU, slow 4G, one deposit page per market
pnpm run measure --runs 10 --pages all         # every market × locale × journey
pnpm run measure --cache warm --network none --cpu 1 --variants vue-spa,vue-ssg
pnpm run measure --help
```

| Option | Default | Meaning |
|---|---|---|
| `--runs` | 3 | Measured loads per variant × page |
| `--cpu` | 4 | CPU slowdown (1 = none) |
| `--network` | `slow-4g` | `none`, `fast-4g`, or `slow-4g` (Lighthouse's mobile figures: 150 ms RTT, 1.6 Mbps down) |
| `--profile` | `none` | The edge's own latency profile (`europe`, `brazil`). It adds to `--network`, so use one or the other. |
| `--cache` | `cold` | `cold`: a fresh context per run. `warm`: one context per page, primed by a load that isn't recorded. |
| `--pages` | `markets` | `markets` (one deposit page each), `all`, or a list like `pl/pl-PL/deposit,br/pt-BR/withdrawal` |
| `--variants` | all six | A comma-separated list |

The checkouts load top-level, with no host, so they use their default settings immediately. The handshake wait the showcase can add is left out on purpose.

## Same text in every variant: `pnpm run parity`

[`scripts/parity.ts`](scripts/parity.ts) loads every variant on all 26 pages through the edge, in Playwright Chromium, and waits for Ready. It fails unless:
- all six show the same checkout text for each page;
- `<html lang>` is the page's locale;
- no raw translation key or unfilled `{placeholder}` appears;
- each variant loads translations its framework's way, for the page's locale only: one lazy chunk in the SPAs and SSG wrappers, one request to `@nuxtjs/i18n`'s messages route in Nuxt, and none in Next.js (the messages come in the RSC payload);
- each variant served its own entry;
- nothing is logged as an error or warning.

It prints a table of the 60 loads. Run it with the demo running (`pnpm start` at the repo root).

## Run it

From the repo root, `pnpm install && pnpm start` builds everything and serves the showcase at **http://localhost:8080**, through the edge server. Each variant loads from `{market}.localhost`.

Opened over HTTPS (**https://localhost**, after `pnpm run setup:domains`, see the [edge README](../edge/README.md#production-host-names-on-your-machine-https)), the showcase loads each variant from its production host instead: `https://checkout.prerender-pay.pl/vue-ssg/v1.2.0/deposit?locale=en-GB`. `pnpm run measure` and `pnpm run parity` stay on `{market}.localhost`, so they need no setup and their numbers stay comparable.

On its own:

```bash
pnpm install
pnpm run build          # panda codegen + tsc + vite build → dist/
pnpm run dev            # http://localhost:5180 (the edge must be running on :8080 for the iframes)
pnpm test               # unit tests + checks on the built dist/
pnpm exec playwright install chromium   # once
pnpm run test:browser   # Vitest Browser Mode: the built showcase against a fake edge
```

Inside the monorepo, use `pnpm -C projects/showcase run build` and `pnpm -C projects/showcase test`. Copied out of the repo, it still installs, builds and tests on its own. Outside the repo, also copy the root `pnpm-workspace.yaml` without its `packages` list, so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

## Tests

- **Unit** ([`test/unit`](test/unit)):
  - nearest-rank median and P90;
  - per-variant summaries, including the visible → usable gap;
  - the CSV export;
  - the host role: reply delay, `hostStartTime`, stale metrics ignored;
  - the runner's order and timeout;
  - the URL shape;
  - the cost panel;
  - links: pending pages resolve to their fallback, UTM parameters, no social networks.
- **Dist** ([`test/dist`](test/dist)): the built head has the author meta, `rel=author`, and JSON-LD with the author as a `Person` whose `sameAs` is the GitHub profile only. The footer and the call to action ship.
- **Browser mode** ([`test/browser`](test/browser)): the built showcase runs against [a fake edge](test/browser/fake-edge.ts) whose checkouts speak the real protocol. The tests check that:
  - all six variants are measured one at a time;
  - SSR server time and build facts reach the table and the cost panel;
  - the host reply delay delays Ready;
  - the framework filter applies;
  - presentation mode shows two variants with LCP and Ready;
  - the SSG entry flag asks only the SSG variants for their SPA fallback;
  - the attribution is rendered.

<!-- links:browser-tests-reading -->
Related reading on testing customer journeys from the outside in:

- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Testing payment flows with outside-in testing (part 2)](https://eduardoac.dev/blog/testing-payment-flows-with-outside-in-testing-part-2?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing for customer journeys and system boundaries](https://eduardoac.dev/speaker/outside-in-testing-strategy-for-customer-journeys-and-system-boundaries?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:browser-tests-reading -->

## Styling

The Park UI components (button, card, badge, segment group, tabs, table, alert and others) are a synced copy of [`react-spa`](../react-spa#styling-park-ui-for-react)'s CLI output, with the same theme and the same Panda CSS 1.12.3 and TypeScript 6.0.3 pins. Layout uses Panda patterns with token values only.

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
