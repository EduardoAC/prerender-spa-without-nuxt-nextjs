# Prerender your SPA without Nuxt or Next.js: static site generation (SSG) for existing Vue and React apps

<!-- links:author-line -->
By [Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:author-line -->

You can add static site generation (prerendering) to an existing Vue or React single-page app without rewriting it or migrating to Nuxt or Next.js. You wrap the unchanged SPA in a separate build that renders one HTML page per market × locale × journey, serve those pages from the CDN you already have, and hand over to the live app in the browser. This repository does exactly that, and measures it side by side against the plain SPA and against framework SSR.

<!-- links:cta -->
**[Read the full write-up on eduardoac.dev →](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)**
<!-- /links:cta -->

<!-- links:demo -->
A static copy of the showcase and the four static variants can run on GitHub Pages: see [The static demo on GitHub Pages](#the-static-demo-on-github-pages).
<!-- /links:demo -->

<!-- links:talk-callout -->
> **Talk:** *Wrapping Your SPA with SSG: Happier Customers, Lower Costs*, AI + JS Monthly London, 26 January 2027.
> [Talk page on eduardoac.dev](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs) · [Event on guild.host](https://guild.host/presentations/wrapping-your-spa-with-lj89a7)
<!-- /links:talk-callout -->

**What "lower costs" and "happier customers" mean here.** The first cost is the customer's: the device time and the serial waits before the checkout appears and becomes usable. Every option in this repo is judged on that first. Infrastructure cost is real but secondary: the SPA and the SSG wrapper reuse a CDN, SSR adds a server on every request, and SSG adds build time, files and invalidation. Engineering cost is real too: two UI definitions, stubs, the handoff, and the question "build time or runtime?" on every change. Happier customers come from the whole performance programme, not from prerendering alone: prerendering moves paint (the form is visible sooner), and readiness moves when the SPA's own start-up gets cheaper: fewer bytes to download and run, and fewer steps that wait for each other.

## Explore it yourself

You need Node 24 (see `.nvmrc`) and pnpm 12. Run `corepack enable pnpm`, or `npm install -g pnpm`. Either way, pnpm switches to the version pinned in `packageManager`.

```bash
pnpm install
pnpm start        # builds everything, then http://localhost:8080
```

Open **http://localhost:8080**. The home page sketches when each kind of checkout becomes visible and when it becomes usable, compares SPA, SSG wrapper and SSR in the order the customer lives a load (before the form, the form on screen, the wait until Pay works, who pays), explains what each number means for the customer, then lays out the three experiments, each on its own page: the **Side by side race**, the **Lab run** and **What it costs**. On the race, pick a market, locale, journey, latency and bandwidth (a preset, or your own round trips to the CDN edge and to the origin), and press **Run**. What the showcase gives you:

- **Side by side** is a race. The Vue variants sit in a row over the React ones, one column per strategy (SPA, SSG wrapper, SSR), and all six start at the same moment. Each card shows its Web Vitals as number cards coloured good, needs improvement or poor: TTFB, FCP, LCP, TBT, INP and CLS, plus Ready, this demo's own mark for when the form is usable, and the gap between LCP and Ready. Under them, a timeline from 0 ms to Ready shows the start-up steps (`config`, `session`, `catalog`) and that gap. They share your CPU and network while they load, so their results are marked *concurrent* and kept apart from runs loaded alone.
- **What this run means for the customer**: under the race, the medians in plain sentences, per framework: which checkout showed the payment form first, which one let the customer pay first, what the SSG wrapper and SSR traded against their SPA, how long each form sat on screen before it worked, and what SSR's first byte cost. A difference inside the runs' own spread reads as "about the same". The costs page shows the same summary for its own runs.
- Every card shows its checkout at full size, in a frame tall enough for the whole page, and its height is fixed before anything loads, so nothing moves while the checkouts render. Two full-height rows don't fit in most windows, so the React row starts below the fold and Chrome may not paint it until you scroll: its LCP can read "n/a". Select one framework, or one variant, for numbers you can rely on.
- **One variant at a time**: select a single variant and it loads alone, with nothing competing.
- **Timelines on one scale**: every variant's median load, stacked on one time axis, so you can compare the LCP → Ready gaps bar against bar.
- **Simulate a slow phone**: one toggle for high latency, slow 4G and a 4× slower CPU in the lab. Switch it off to get your settings back.
- **Results**: median and P90 of TTFB, FCP, LCP and Ready, medians of TBT, INP and CLS, the start-up chain stage by stage, requests and bytes by type, SSR server time and each build's facts. Export them as CSV or JSON.
- **What it costs**: its own page, the SPA, SSG and SSR trade-offs, filled in from the build reports and from your runs. Measure them right there (each checkout loaded alone, N times) or bring your race results.
- **Lab run**: its own page, with the same controls as the race. A web page can't slow your CPU, so `pnpm start` also runs a local lab. It loads each checkout in its own Chromium with the CPU slowed down (up to 6×) and shows a filmstrip of each on one time axis.

For numbers you can reproduce and share, run `pnpm run measure` in a second terminal, change one thing, measure again, then `pnpm run compare` the two runs ([tooling](#tooling)).

### The static demo on GitHub Pages

The static half of the demo also runs on GitHub Pages: the showcase and the four static variants (`vue-spa`, `vue-ssg`, `react-spa`, `react-ssg`), loaded over the reader's own network from the Pages CDN. Pages serves files and runs no code, so this copy has no edge server: no latency or bandwidth profiles, no cold cache, no start-up scenarios and no Nuxt or Next.js variants. Its Lab run runs in your browser instead of its own Chromium: the page slows the CPU itself, approximately, and films the load: from a recording of the tab if you allow it, or drawn from the checkout's page if not.

`pnpm run pages:build` builds it into `_site/` (`scripts/build-pages.ts`), and `pnpm run pages:preview` serves that folder the way Pages does: no rewrites, and the query string ignored. To fit a static host, the build:

- builds every project for the site's path (`/prerender-spa-without-nuxt-nextjs/` on github.io, or `--base /` for a custom domain), through `SITE_BASE`, which each Vite config reads;
- replaces the CloudFront Function's rewrite: the showcase asks for the file the function would have picked (`/vue-ssg/ssg/pl/pl-PL/deposit/?market=pl&locale=pl-PL`), and each SPA entry is copied to its page paths (`/vue-spa/deposit/`);
- serves the mock API as JSON files, in the layout the AWS deploy uses (`/api/pl/eligibility/deposit.json`). Each checkout page carries a `<meta name="prerender-pay:api">` naming that folder, and the API client reads it. Without the meta, the routes stay the dynamic ones the edge answers.

The build leaves the projects' `dist/` folders built for the Pages path, so run `pnpm run build` (or `pnpm start`, which builds first) before you use the local edge again.

`.github/workflows/pages.yml` builds and deploys it on every push to `main`. It needs **Settings → Pages → Source: GitHub Actions** once. After the first deploy, set `"pending": false` on `project.demo` in `contract/links.json`, then run `pnpm run links`, and the README links straight to it.

**Production host names, over HTTPS (optional).** The markets can also run on their real URL shape, `https://checkout.prerender-pay.pl/deposit?locale=en-GB`, on your machine. Run `pnpm run setup:domains`: it checks your hosts file and the certificate, and prints the steps still missing. Those steps change your machine, so you run them yourself: four `/etc/hosts` lines (with sudo), then [mkcert](https://github.com/FiloSottile/mkcert) (`mkcert -install` once, then `pnpm run setup:domains --certs`). After that, `pnpm start` also serves **https://localhost** (or `:8443` when 443 is taken), and the showcase loads each variant from `https://checkout.prerender-pay.{tld}/{variant}/{page}`. Without the setup, everything runs on plain HTTP as above.

## One checkout, six ways

A fictional multi-market checkout, **Prerender Pay** (deposits and withdrawals, embedded by host apps in an iframe), built six ways. All six use the same UI components (Park UI), the same theme, the same fixtures and the same start-up chain. Only the rendering strategy differs.

| Framework | SPA | SSG wrapper around the SPA | SSR |
|---|---|---|---|
| Vue 3.5 | [`vue-spa`](projects/vue-spa): Vite, runtime start-up chain | [`vue-ssg`](projects/vue-ssg): **vite-ssg** around the unchanged SPA | [`vue-ssr`](projects/vue-ssr): Nuxt 4 |
| React 19 | [`react-spa`](projects/react-spa): Vite, runtime start-up chain | [`react-ssg`](projects/react-ssg): **a small prerender script** around the unchanged SPA | [`react-ssr`](projects/react-ssr): Next.js 16 App Router |

Alongside them:

- [`edge`](projects/edge): a local CloudFront + S3 stand-in that runs **the same CloudFront Function** as production. It picks the prerendered file per market × locale × journey, and the SPA is always the fallback.
- [`showcase`](projects/showcase): the host app. It embeds every variant, races them side by side (Vue over React, aligned by strategy) or loads one alone, answers their handshake, and measures TTFB, FCP, LCP, Ready, TBT, INP and CLS, requests and bytes, with medians, P90s, a plain-words summary of what each run means for the customer, and a "what it costs" panel. It also runs the CPU lab and holds the `measure`, `compare` and `parity` scripts.
- [`infra`](projects/infra): an AWS CDK stack that deploys the static variants to S3 + CloudFront behind that function, with immutable assets, a short HTML TTL and a scoped invalidation.

**The SSG wrappers don't change the SPA.** `projects/vue-ssg/src/spa` and `projects/react-ssg/src/spa` are byte-identical copies of the SPAs' `src/`, and CI fails if they drift (`scripts/check-sync.ts`). Everything the wrapper adds lives next to that copy.

## SPA vs SSG vs SSR, as the customer feels it

How fast a checkout *feels* comes down to two moments: when the customer sees the payment form (LCP), and when tapping Pay works (Ready, this demo's own mark). Between them, the form is on screen but doesn't respond yet. Each strategy moves those moments differently. Medians from the [committed run](docs/FINDINGS.md#the-committed-run) (4× CPU, slow 4G's bandwidth, the origin 100 ms away), Vue / React:

| | SPA | SSG wrapper | SSR (Nuxt / Next.js) |
|---|---|---|---|
| Before the form, the customer sees | A blank frame, then a skeleton (FCP 552 / 804 ms) | A blank frame, until the page arrives from the CDN | A blank frame, while a server builds the page |
| First byte (TTFB) | 22 / 22 ms, from the CDN edge | 22 / 22 ms, from the CDN edge | 119 / 116 ms, from the origin, every visit |
| The form is on screen (LCP) | 772 / 1016 ms | **216 / 220 ms** | 324 / 532 ms |
| Then, until Pay works | No wait: the form appears already working | The form, disabled, for 571 / 724 ms | The form, unresponsive until hydrated, for 672 / 845 ms |
| Pay works (Ready) | **744 / 987 ms** | 792 / 949 ms | 994 / 1390 ms |
| Who pays | The customer, in serial waits | The team: a build per page, and the handoff | Infrastructure: a server on every request, and a migration |

What it means for the customer:
- **The SSG wrapper is the fastest to look at.** The form is on screen in about 0.22 s with either framework, 0.55 to 0.8 s before the SPA, from the same CDN and with no rewrite. While the checkout gets ready, the customer looks at the real form, not a skeleton.
- **It isn't faster to use.** Pay works within about 50 ms of the SPA, because the same live calls gate it. The prerendered form stays disabled until then, so a tap can't act on build-time data, but a long gap still reads as "broken". Shorten it the way you'd speed up the SPA: fewer bytes, fewer waits in a row.
- **SSR shows the form early and is usable last.** It pays a round trip to the origin before the first byte, on every visit, then ships the most JavaScript to hydrate.
- **The SPA has no gap, only a longer wait.** Its form appears already working, after a skeleton. Every serial step in its start-up chain is time the customer stares at that skeleton, and a far market pays each one again.

The showcase measures the same thing on your machine and network, and writes the same sentences from your own runs.

## How it fits together

```mermaid
flowchart LR
  subgraph Host["Host app (the showcase)"]
    H[iframe per variant<br/>answers the handshake<br/>collects metrics]
  end
  subgraph Edge["Edge: CloudFront Function (viewer request)"]
    F{"market from the host<br/>page from the path, locale from the query"}
  end
  subgraph Origin["Origin: S3 or the local edge server"]
    SPA["/{variant}/index.html<br/>SPA entry (the fallback)"]
    SSG["/{variant}/ssg/{market}/{locale}/{page}/index.html<br/>prerendered pages"]
    API["/api<br/>mock API"]
  end
  SSR["Nuxt :3001 / Next.js :3002<br/>render per request"]
  H -- "pl.localhost:8080/vue-ssg/v1.2.0/deposit?locale=pl-PL" --> F
  F -- known combination --> SSG
  F -- unknown, or entry=spa --> SPA
  F -- "/vue-ssr, /react-ssr" --> SSR
  SSR -- "server-side fetch" --> API
  SPA -. "browser fetch" .-> API
  SSG -. "client upgrade" .-> API
```

The browser URL never changes: every variant derives its page model (market, locale, journey, release) from the URL it shows, the host, the path and the query, not from a router's state.

## What to look at

1. **The SPA's serial start-up chain** ([`vue-spa`](projects/vue-spa#what-it-demonstrates)). The HTML is an empty `#app`, and nothing can paint until these finish, in order:
   1. the bootstrap;
   2. the host handshake;
   3. one parallel group of API calls;
   4. payments resolution;
   5. the method chunk.

   LCP ≈ Ready: the form appears already usable, late. The high-latency profile lengthens the stages that wait on the network: the live calls pay the origin's round trip, the scripts the CDN edge's. The handshake, the translations and the payments resolution cost no network, so latency doesn't touch them. Add `?startup=serial` to see what two more awaited calls cost, and `?startup=fixed` to see them shortened.
2. **The SSG wrapper's visible-vs-usable gap** ([`vue-ssg`](projects/vue-ssg), [`react-ssg`](projects/react-ssg)). The form is in the first HTML response, so LCP moves to the first paint. Ready doesn't move much, because the same live calls still gate it. *Prerendering moves paint, not readiness.* That gap is the core lesson, and every card in the showcase shows it: LCP beside Ready, and the gap between them.
3. **The handoff** ([`vue-ssg`'s client upgrade](projects/vue-ssg/src/ssg/upgrade.ts)). Build-time stand-ins (no player, no channel, full eligibility) are swapped for live values in a fixed order. Four handoff bugs are each prevented and tested:
   - ignored URL settings;
   - a lost Ready;
   - monitoring in the wrong environment;
   - over-sampled traces.
4. **The default state you didn't design.** With no session at build time, a withdrawal page would tell every customer "no saved bank account". The wrappers render a neutral "checking" state instead, and a test checks every prerendered page.
5. **The cost of SSR** ([`vue-ssr`](projects/vue-ssr), [`react-ssr`](projects/react-ssr)). The document comes from the origin, not the CDN edge, so TTFB includes that round trip plus the server's API calls (`Server-Timing` shows them): 116 to 119 ms against 22 ms for a static page under the high-latency profile. There's a server on every request, and Ready comes after hydration plus the handshake, so it follows how much JavaScript the framework ships ([findings](docs/FINDINGS.md)).
6. **The edge** ([`edge`](projects/edge), [`infra`](projects/infra)). One CloudFront Function, the same file locally and in AWS, resolves the request to a static file with no origin round trip. Unknown combinations get the SPA, with HTTP 200.

## The options, and where the boundary is

| Option | What changes | Paint potential | Rewrite effort | New infrastructure |
|---|---|---|---|---|
| Keep optimising the SPA | Fewer, parallel waits | Moderate | None | None |
| Split or tree-shake per market | Less JS per market | Low until the code tree-shakes | Import refactors | A bundle per market |
| Framework app (Nuxt/Next) | A new app | Highest | Rebuild the journeys | New build and deploy |
| Request-time SSR | HTML per request | High | Make the app server-safe | A server cluster: render, fetch, cache |
| **Prerender (SSG wrapper)** | HTML per route, at build time | High | A wrapper plus a new bootstrap | **None: the existing CDN** |

**The boundary rule: if it varies per user or per session, it stays in the SPA.**

| Known at build time (prerender it) | Known only at runtime (keep it live) |
|---|---|
| Market and locale | User session and balance |
| Journey: deposit or withdrawal | Feature flags and experiment arms |
| Translations and theme | Method eligibility |
| Payment method layout | Host channel: web, Android or iOS |

Every option is valid, and none is free. The SSG wrapper is worth it when the content is predictable per market × locale × journey. What you accept in return:
- two places that define the payment UI (the lazy SPA entry and the eager prerender entry);
- stubs for client-only SDKs;
- the question "build time or runtime?" on every change.

## Run one project on its own

Every project is a package in the pnpm workspace, and it also stands alone:

```bash
pnpm -C projects/vue-ssg run dev            # one project, inside the repo
pnpm -C projects/vue-ssg run build
pnpm -C projects/vue-ssg test
pnpm -C projects/vue-ssg run test:browser   # Vitest Browser Mode against the build (pnpm -C projects/vue-ssg exec playwright install chromium, once)
```

To take one out of the repo, copy its folder anywhere. It has its own dependencies, configs, fixtures and README. Also copy the root `pnpm-workspace.yaml`, with its `packages` list narrowed to the project itself (`- .`), so the same supply-chain settings apply. pnpm 12 refuses a workspace file with no `packages` list at all:

```bash
cp -r projects/react-ssg ~/somewhere/react-ssg
sed 's#^  - projects/\*$#  - .#' pnpm-workspace.yaml > ~/somewhere/react-ssg/pnpm-workspace.yaml
cd ~/somewhere/react-ssg && pnpm install && pnpm run build && pnpm test && pnpm run dev
```

`node scripts/check-standalone.ts` proves this for every project, in CI too.

## Tooling

| Command (repo root) | What it does |
|---|---|
| `pnpm start` | Builds everything, then starts Nuxt on 3001, Next.js on 3002, the edge on 8080 and the showcase's lab on 8090 (`--no-build` skips the builds) |
| `pnpm run setup:domains` | Checks the optional HTTPS setup for the production host names and prints what's missing (`--certs` makes the certificate with mkcert) |
| `pnpm run build`, `pnpm test`, `pnpm run test:browser` | Every workspace |
| `pnpm run measure` | Playwright Chromium, every variant × page, CDP network + CPU throttling → `projects/showcase/results/`, with the start-up chain stage by stage |
| `pnpm run compare <before> <after>` | What changed between two `measure` runs, per variant: before → after, with the changes inside the runs' own spread marked ≈. It warns when the runs used different settings |
| `pnpm run parity` | Playwright Chromium, all 26 pages × 6 variants through the edge: the same text after Ready, the right `<html lang>`, no raw translation key, and each variant's own translations request for the page's locale only (a lazy chunk in the SPAs and SSG wrappers, `@nuxtjs/i18n`'s messages route in Nuxt, none in Next.js) |
| `pnpm run pages:build`, `pnpm run pages:preview` | Builds the static demo into `_site/` for GitHub Pages (`--base /` for a custom domain), and serves it the way Pages does ([details](#the-static-demo-on-github-pages)) |
| `pnpm run links` | Renders the README link blocks (author line, call to action, talk, further reading) from `contract/links.json` |
| `pnpm run typecheck` | Type-checks the root scripts. Each project checks its own as part of `build`. |
| `pnpm run check` | The repository checks below, in order |
| `pnpm run verify` | Type-check, build, test, then `pnpm run check` |

### Checks and CI

Each check is a TypeScript script in [`scripts/`](scripts) that Node runs directly, and each guards one claim the repo makes:

| Check | What it guards |
|---|---|
| [`check-sync.ts`](scripts/check-sync.ts) | **No rewrite, and no drift.** The SSG wrappers' `src/spa/` is byte-identical to their SPA's `src/`, and every copy of the contracts, fixtures, translations, links and edge function matches `contract/`. The README link blocks are current. `--fix` copies the sources over the copies. |
| [`check-i18n.ts`](scripts/check-i18n.ts) | Every locale has the same keys and placeholders, and no text that vue-i18n and i18next would read differently (`@`, `\|`, stray braces). |
| [`check-standalone.ts`](scripts/check-standalone.ts) | **Self-containment.** Each project, copied out of the repo with the root's supply-chain settings, installs, builds and tests on its own. |
| [`check-links.ts`](scripts/check-links.ts) | Every link in `contract/links.json` answers 200. Pages marked `pending` are skipped, and the READMEs link to their fallback until they exist. |
| [`check-leaks.ts`](scripts/check-leaks.ts) | The demo stays fictional: no secrets or internal host names, plus a local-only term list when it's present. |

[CI](.github/workflows/ci.yml) runs on every pull request and push to `main`:
- one job type-checks the root and runs `check-sync`, `check-i18n`, `check-links` and the leak scan;
- one job per project runs `check-standalone` for it, then, except for `edge` and `infra`, its browser tests (Vitest Browser Mode in Playwright Chromium) against its build;
- one job runs `cdk synth` on the real builds of the four static variants, with no AWS credentials.

[`pages.yml`](.github/workflows/pages.yml) builds the static demo and deploys it to GitHub Pages on every push to `main`.

Every Node script in the repo is TypeScript that Node 24 runs directly (type stripping), with no build step. That covers the checks, the edge server, the preview and SSR start servers, the prerender and the measure runner. JavaScript stays only where a runtime requires it: the CloudFront Function, the PostCSS configs and one Turbopack loader.

### Dependency policy

- **30-day release-age gate.** Installs use pnpm with `minimumReleaseAge: 43200` (30 days) in [`pnpm-workspace.yaml`](pnpm-workspace.yaml). pnpm refuses any version published less than 30 days ago, direct or transitive, so a compromised release has a month to be caught before it can land here. Every pin is the newest version that's at least 30 days old.
- **Build scripts are blocked by default.** Dependency build scripts run only for packages listed in `allowBuilds` (just esbuild).
- **Strict `node_modules`.** A project can only import what its own `package.json` declares, which backs the self-containment rule.

## Documentation

| Document | What's in it |
|---|---|
| [`docs/FINDINGS.md`](docs/FINDINGS.md) | What was measured, what it shows, and how to read the numbers |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Version pins, engineering decisions and workarounds, with the reasons behind them |
| [`docs/PROJECT-BRIEF.md`](docs/PROJECT-BRIEF.md) | What the project sets out to show, the patterns it implements, and how success is judged |
| [`PLAN.md`](PLAN.md) | The contracts between projects, the milestones and their acceptance criteria |
| [`docs/REPO-SETTINGS.md`](docs/REPO-SETTINGS.md) | GitHub repository settings (description, website, topics) |
| Each project's README | How that variant works, how to run it on its own, and how it compares |
| [Add SSG to your own Vue SPA](projects/vue-ssg#add-ssg-to-your-own-vue-spa-step-by-step), [… React SPA](projects/react-ssg#add-ssg-to-your-own-react-spa-step-by-step) | Step by step, from the first measurement to the second: what fits, the build, the stand-ins, the client upgrade, the edge, the handoff tests |

## FAQ

**Can I use SSG without Nuxt?**
Yes. [`vue-ssg`](projects/vue-ssg) wraps an unchanged Vue 3 + Vite SPA with [vite-ssg](https://github.com/antfu-collective/vite-ssg). It uses a second Vite config, routes generated from the markets config, stand-ins for what only the runtime knows, and a client upgrade before the live mount. The SPA's source isn't touched. To do the same to yours, follow [the step-by-step guide](projects/vue-ssg#add-ssg-to-your-own-vue-spa-step-by-step).

**Can I prerender a React SPA without Next.js?**
Yes, and you don't need a framework for it. [`react-ssg`](projects/react-ssg) does it with [a 69-line script](projects/react-ssg/scripts/prerender.ts): a Vite client build, a Vite SSR build, and `renderToString` per page into the client's `index.html`. In the browser, `createRoot` replaces the prerendered DOM after the client upgrade, so there are no hydration mismatches. [The step-by-step guide](projects/react-ssg#add-ssg-to-your-own-react-spa-step-by-step) walks through doing it to yours.

**SPA vs SSG vs SSR: which is faster?**
It depends on the moment you ask about. To see the form, the SSG wrapper is fastest (about 0.22 s here), then SSR, then the SPA. To pay, the SPA and the SSG wrapper are about level, and SSR comes last, because it hydrates more JavaScript. The [comparison above](#spa-vs-ssg-vs-ssr-as-the-customer-feels-it) has the numbers and what each one means for the customer.

**SSG vs SSR: what does each cost?**
- **SSG:** you pay at build time (N pages, build minutes, invalidation) and in engineering (stand-ins, stubs, eager imports, a handoff with its own bugs). It runs on the CDN you already have.
- **SSR:** you pay on every request: a server's latency, capacity, cold starts and monitoring, plus a framework migration. In return you get live data in the first HTML.

The showcase's "what it costs" panel puts the measured numbers next to these.

**Why did LCP improve but time to interactive didn't?**
Because prerendering moves paint, not readiness. The prerendered form is visible from the first response, but it becomes usable only once the same live work is done: the host handshake, the session and eligibility calls, and the payments resolution. Measure LCP (visible) and Ready (usable) separately, and credit each change only for the metric it moved. To move Ready, ship fewer bytes and shorten the chain: compression alone moved Ready by about a second in the [committed runs](docs/FINDINGS.md#what-compression-changed), and the checkouts' `?startup=serial` and `?startup=fixed` scenarios let you measure what parallelising two awaited calls moves.

**How do I serve a prerendered page per market or locale from a CDN?**
Use a CloudFront Function on viewer request, not Lambda@Edge. It reads the market from the host, the page from the path and the locale from the query, then rewrites the URI to `ssg/{market}/{locale}/{page}/index.html` (or a pinned release's `index-v{version}.html`) before the cache lookup. Anything it doesn't know falls through to the SPA. See [`edge`](projects/edge) and [`infra`](projects/infra).

**Does the SSG wrapper hydrate?**
No. The client restores the build-time state, runs the whole client upgrade, then mounts, and the live render replaces the prerendered DOM. That's simpler to reason about, at the cost of rendering again what's already on screen.

**Will my experiments break?**
At build time there's no user and no arm, so the build renders control, and users in a variant briefly see control until the live app takes over. Experiments are left out of this demo on purpose. If yours change above-the-fold content, keep them out of the prerendered part.

**How do I translate a prerendered SPA with vue-i18n or react-i18next?**
Create a new instance per page: one per SPA start, per prerendered page and per SSR request, never a shared module-level one. Keep the translation files in the app's source (`src/translations/`), not behind an API. The SPAs load the locale's file as a lazy chunk inside their start-up `Promise.all` and build the instance before the hidden render; Vue precompiles the messages at build time. The SSG builds bundle the same files and bake the text into every page, and the client upgrade loads the same chunk before the live mount. Nuxt uses `@nuxtjs/i18n`, and Next.js imports the locale's file on the server and passes the messages in the RSC payload. It costs 17 to 59 KB of JS per page and 89 to 287 ms to Ready, or 96 KB and 633 ms with `@nuxtjs/i18n` in Nuxt, measured in [`docs/FINDINGS.md`](docs/FINDINGS.md#what-the-i18n-libraries-cost).

**How accurate are the numbers?**
They're directional. The showcase's Side by side race loads the variants in your browser (a Vue row over a React row), started together and marked concurrent; select one variant to load it alone. `pnpm run measure` gives each cold run a fresh browser context and throttles CPU and network. Both report medians and P90s with the run count. Compare variants within one metric, on the same page and profile. No statistical test is run.

## Background

<!-- links:talk-background -->
This repository is the runnable companion to the talk *Wrapping Your SPA with SSG: Happier Customers, Lower Costs* (AI + JS Monthly London, 26 January 2027). It stands on its own: you don't need to have seen the talk. Slides and the recording: [the talk page on eduardoac.dev](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs), and the event on [guild.host](https://guild.host/presentations/wrapping-your-spa-with-lj89a7).
<!-- /links:talk-background -->

The case it's based on: one SPA served many markets from a healthy CDN, yet a market far from the origin, on lower-end devices, waited seconds for the checkout. The problem wasn't delivery. It was what the app serialised at start-up, paid again at every round trip. The business couldn't freeze delivery for a rewrite or a framework migration, so the fix had to be incremental and reversible: prerender what's predictable, keep what's per-user live, and keep the SPA as the fallback. Every name, number and brand here is fictional.

<!-- links:further-reading -->
## Further reading on eduardoac.dev

- [Read the full write-up on eduardoac.dev](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The conference talk behind this demo](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The talk's event page on guild.host](https://guild.host/presentations/wrapping-your-spa-with-lj89a7)
- [Optimising a payment frontend's critical path](https://eduardoac.dev/speaker/optimising-payment-frontend-critical-path-from-16s-to-under-3s?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Improving Vue SPA performance with hybrid static site generation](https://eduardoac.dev/speaker/improving-vue-spa-performance-with-hybrid-static-site-generation?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Scaling an embedded payment frontend: engineering evolution](https://eduardoac.dev/speaker/scaling-a-payment-frontend-20-months-of-engineering-evolution?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [How we migrated S3 and CloudFront without customer disruption](https://eduardoac.dev/blog/frontend-infrastructure-at-scale-aws-s3-cloudfront-migration?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [The initialisation trap in TypeScript](https://eduardoac.dev/blog/the-initialisation-trap-in-typescript?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [From release candidates to continuous deployment](https://eduardoac.dev/blog/from-release-candidates-to-continuous-deployment-player-cashier-journey?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Outside-in testing: building confidence for continuous deployment](https://eduardoac.dev/blog/outside-in-testing-strategy-building-confidence-for-continuous-deployment?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:further-reading -->

<!-- links:author -->
## About the author

[Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs) is a frontend engineer and speaker who works on web performance, payment frontends and edge delivery.
This repository is part of his work on rendering strategies: [read the full write-up](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs), see [his talks](https://eduardoac.dev/speaker?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs) and [his articles](https://eduardoac.dev/blog?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs), or [learn more about him](https://eduardoac.dev/about?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).
<!-- /links:author -->

## License

[MIT](LICENSE). If you reference this work, GitHub's "Cite this repository" uses [`CITATION.cff`](CITATION.cff).
