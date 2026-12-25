# Project brief: prerender an existing SPA without Nuxt or Next.js

Created by [Eduardo Aparicio Cardenes](https://eduardoac.dev). Project page: https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs. It accompanies his talk *Wrapping Your SPA with SSG: Happier Customers, Lower Costs* at AI + JS Monthly London, 26 January 2027 ([guild.host](https://guild.host/presentations/wrapping-your-spa-with-lj89a7)).

This brief is the baseline for the whole repository. It says what the project is meant to do, the story it tells, what each variant must show, which patterns to build, and how success is judged. `PLAN.md` turns it into milestones. **If the two disagree, this brief wins:** raise the conflict instead of quietly choosing one.

---

## 1. Purpose

Show, with runnable code and measured numbers, how to add static site generation (SSG, or prerendering) to an **existing** Vue or React single-page app **without rewriting it or migrating to Nuxt or Next.js**. Then compare that approach honestly against a plain SPA and against framework SSR.

The single message the repo must leave behind:

> **Every rendering strategy is valid, and none of them is free.** Wrapping your SPA with SSG pays off when what the customer first sees is predictable per market × locale × journey. The complexity doesn't live in the static part. It lives in the handoff from the static page to the live app.

## 2. Audience and the questions it answers

Frontend and full-stack engineers who own an SPA that is slow for some users, and who are being told "just move to Next.js or Nuxt". They arrive from searches like:

- "Can I use SSG without Nuxt?"
- "How do I prerender a React SPA without Next.js?"
- "SPA vs SSG vs SSR: which is faster, and what does each cost?"
- "Why did my LCP improve but time to interactive didn't?"
- "How do I serve a prerendered page per market or locale from a CDN?"

After 5 minutes with the showcase, a visitor should be able to answer each of these from what they saw, not from what they read.

## 3. The problem story (fictional, but true to life)

**Prerender Pay** is a checkout (deposits and withdrawals) embedded by host apps in an iframe or WebView. It serves several markets and locales.

- **One build for every market.** It's one SPA that decides everything at runtime: the market from the hostname, the locale from the query string, the journey from the path, and the payment methods from an eligibility API. That design is good for launching markets quickly.
- **The cost of that design:** the HTML is an empty `#app`. Nothing from the checkout can paint until a **serial start-up chain** finishes (see §6.1).
- **Who pays it:** a market far from the origin, with lower-end devices, pays the round trip again at every serial stage that waits on the network: each awaited call and each script the chain loads in turn. Stages that run on the device (the handshake reply, the state, the payments resolution) don't get longer. The CDN is healthy and cache hits are high, so delivery isn't the problem. Latency is a tax on each awaited call, so the more of them in a row, the more a far market pays; it's not the root cause.
- **The real question** is therefore not "why is market X slow?" but **"what does our app serialise at start-up?"**
- **The constraint:** the business can't freeze delivery for months. A per-market rewrite forks the product. A framework migration freezes every market. The fix has to be incremental and reversible, with the old path kept as a fallback.

The demo recreates this with fictional data and a network-profile switch, so visitors can feel the chain get worse as latency grows.

## 4. The decision: options and the boundary

Five options are compared against the same constraints. The README must present them as a table.

| Option | What changes | Paint potential | Rewrite effort | New infrastructure |
|---|---|---|---|---|
| Keep optimising the SPA | Fewer, parallel waits | Moderate | None | None |
| Split or tree-shake per market | Less JS per market | Low until the code tree-shakes | Import refactors | A bundle per market |
| Framework app (Nuxt/Next) | A new app | Highest | Rebuild the journeys | New build and deploy |
| Request-time SSR | HTML per request | High | Make the app server-safe | A server cluster: render, fetch, cache |
| **Prerender (SSG wrapper)** | HTML per route, at build time | High | A wrapper plus a new bootstrap | **None: the existing CDN** |

**The boundary rule:** *if it varies per user or per session, it stays in the SPA.*

| Known at build time (prerender it) | Known only at runtime (keep it live) |
|---|---|
| Market and locale | User session and balance |
| Journey: deposit or withdrawal | Feature flags and experiment arms |
| Translations and theme | Method eligibility |
| Payment method layout | Host channel: web, Android or iOS |

**What we accept:**
- two places that define the payment UI (the lazy SPA entry and the eager prerender entry);
- stubs for client-only SDKs;
- the question "build time or runtime?" on every change.

This is framed as a step that proves value, not the end state.

## 5. What each project must demonstrate

These are **directional expectations**, not targets. The demo must never be tuned to fit them. If measurements disagree, investigate and report what's true.

| Project | Expected to show | Watch for |
|---|---|---|
| `*-spa` | TTFB low. FCP is the skeleton. **LCP ≈ Ready**: the form appears already usable. Method chunks are requested only after the live calls. Under the high-latency profile, the stages that wait on the network get longer (the live calls, the method chunk); the ones that run on the device don't. | Waterfall depth, request count after the API calls |
| `*-ssg` | TTFB ≈ SPA (static from the CDN). **LCP much earlier**: the form is in the first HTML response. **Ready ≈ SPA**: the same live calls still gate usability. A slightly larger first load (eager method UI plus serialised state). A possible small CLS when the live render replaces the prerendered DOM. A build that emits N pages. | The visible-vs-usable gap. It's the core lesson. |
| `*-ssr` (Nuxt/Next) | TTFB higher (server render plus server-side data fetch). LCP early. Ready after hydration plus the client handshake. A server cost on **every request**, shown through `Server-Timing`. | Server time, the hydration payload, and the infrastructure the variant needs |
| `showcase` | All of the above side by side for the same market, locale, journey and network profile, with medians and P90s and a "what it costs" panel. | A visitor understands the trade-offs without reading code |
| `edge` | One CloudFront Function resolves market (from the host), page (from the path) and locale (from the query) to the right prerendered file, with the SPA as the fallback. The same file runs locally and in AWS. | The browser URL never changes |
| `infra` | The static variants deploy behind that function with sensible cache policies | Versioned files plus a stable alias, scoped invalidation |

## 6. Patterns to implement

These are the substance of the repo. Each must be visible in code, named in comments, and explained in the project README.

### 6.1 The SPA start-up chain (both frameworks)

Implement it explicitly, in this order, so the waterfall is easy to read:

1. **HTML**: an empty `#app`, so the frame is blank.
2. **Bootstrap**: load the entry JS and CSS, start error monitoring, resolve the context from the URL (market from the host, theme and locale from the query), then paint the **skeleton**.
3. **Settings handshake** with the host (`postMessage`). It's sequential, and nothing after it can start until the host replies.
4. **One parallel group** (`Promise.all`): player details, eligibility for the journey, and translations. Flags are static for the demo. They cost no network time, but they're still an explicit step.
5. **Init stores**, then **payments resolution** (flags × eligibility), then render the checkout **hidden** under the skeleton.
6. **Each enabled method** is its own async chunk (`defineAsyncComponent` / `React.lazy`). It's requested only now, which costs one more round trip.
7. **Ready** fires when the **default** method mounts. The skeleton is removed, so the form is visible and usable in the same frame.

### 6.2 The wrapper: build time vs runtime

- A **separate Vite config** for the prerender build, so the SPA build is untouched. Each path has its own build, test and preview commands.
- **Routes are the dimensions:** market × locale × journey. They're generated from one markets config, alongside a page model (normalise → split → validate → canonical path and file). Adding a market means adding a config entry, not duplicating the app.
- **Output:** HTML plus serialised store state per page, versioned (`index-v{version}.html`) with a stable alias, on the **existing CDN**. Prerender assets live under their own path prefix, so every error shows which path failed.
- **No hydration.** The client restores the store, runs the whole **client upgrade**, and only then mounts. The mount **replaces** the prerendered DOM with a live render. This is simpler to reason about, at the cost of re-rendering what's already on screen. Say so plainly.

### 6.3 Making a browser app renderable at build time

Plain Vue and React SPAs have no equivalent of Next.js's `"use client"` or Nuxt's `<ClientOnly>`. So the wrapper builds four of its own:

1. **Eager imports.** The prerender entry imports every method's UI, because the build render won't fetch lazy chunks.
2. **Stubs for client-only SDKs**, such as the card, payment-provider, flags and logger SDKs. They're swapped for no-ops by plugins in the prerender config only. A stand-in user with full eligibility lets the form render without a network.
3. **Honest optionality.** The host channel can't be known at build time, so it's typed optional and checked once settings arrive. The check fails loudly if the channel is still missing.
4. **Side-effect guards.** Analytics and metrics never run during the build (`import.meta.env.SSR`), so a prerender never counts as a visit.
- **The cost:** the prerender entry ships every method's UI. Measure the bundle difference and show it. Don't claim it's free.

### 6.4 Runtime assumptions that prerendering exposes

- **Async components.** The build render doesn't wait for lazy chunks, so the HTML has the frame but no method UI. Fix it with eager imports in the prerender entry. **The lesson:** dynamic loading saves bytes in an SPA, but it serialises start-up.
- **Experiments.** At build time there's no user and no arm, so the build renders **control**. The live app takes over afterwards, which means variant users briefly see control. This is optional in the demo; see the question in `PLAN.md`.
- **Default states.** With no session at build time, a withdrawal page renders its **empty state** ("no saved bank account") to **every** customer. **The fix:** a neutral, session-dependent placeholder, and design that state on purpose. Every SSG project needs a test proving the prerendered HTML never contains the empty-state copy.

### 6.5 The handoff: where the two worlds collide

- The store initialises in **three phases**:
  - **foundations:** logger, adapter, translator, runtime context;
  - **configuration:** settings, start time;
  - **session:** user, services.
- At build time each phase holds stand-ins. In the browser, real values arrive at different moments of the upgrade.
- **The upgrade order** is: error monitoring first, then the runtime context re-derived from the URL, then the real logger, translator and host adapter, then the settings handshake, then translations, player and eligibility, then **re-apply URL settings**, then the live render, then Ready.
- **Handoff bugs** the code must prevent, each with a test:
  - **Ignored settings.** The upgrade keeps build-time defaults, so settings passed in the URL are lost. Re-apply them after the upgrade.
  - **Lost load metrics.** The restored state already says "not loading", so Ready never fires. Fire Ready **once**, after the upgrade.
  - **Wrong environment.** Monitoring is configured inside the upgrade. Start it **first**, before the upgrade.
  - **Over-sampled traces.** Each entry is measured with different settings. Use **one** shared monitoring config.
- **The two rules:**
  1. The first live render must match the prerendered HTML, or the user sees a jump.
  2. Load metrics start only after the upgrade. Error monitoring starts first.
- **Deeper lesson:** the store's types claimed values were always present when the lifecycle didn't guarantee it, so TypeScript couldn't warn us. Type the phases honestly.

### 6.6 Ship architecture like a feature

- **Both entries ship in every build.** The host chooses one with a per-market flag, and the **SPA is always the fallback**. In the demo, the showcase plays the host's role.
- **Static pages move a class of bugs into the delivery pipeline.** Treat each HTML variant as a deployable artefact: version it, alias it, test it, route it.
  - Browser-mode tests run against the built output.
  - Uploads must update the stable alias.
  - Cache invalidation failures must be visible, not silent.
  - Watch for the host resolving the version too late on a direct refresh.

### 6.7 Edge resolution

- **The URL shape:** `https://checkout.prerender-pay.pl/deposit?locale=pl-PL`, or `…/v1.2.0/deposit?locale=pl-PL` to pin a release.
- **A CloudFront Function (viewer-request)** does the resolution:
  - the **market** comes from the domain, using a regular expression;
  - the **locale** comes from the `locale` query parameter;
  - the **page** comes from the last path segment (`/deposit`), optionally after a release segment (`/v1.2.0/deposit`); without one, the edge serves the current release;
  - it rewrites to `ssg/{market}/{locale}/{page}/index.html` (or `index-v1.2.0.html` for a pinned release).
- Any other page path falls through to the SPA entry.
- Locally, `{market}.localhost` names the market with no setup. The production hosts also work over HTTPS once the reader adds hosts-file lines and a mkcert certificate (`pnpm run setup:domains` prints the steps).
- The browser URL never changes, so apps derive their page model from the URL they show (host, path and query), not from a router's state.

## 7. Measuring honestly

- **Visible ≠ usable.** Report LCP (visible) and Ready (usable) separately, always side by side. They start from different points (navigation vs host start time). Compare bars within a metric, never across metrics.
- **Compare like with like.** Use the same build, the same profile and the same page. Run concurrently, or interleave runs, rather than comparing before with after.
- **Credit each change only for the metric it moved.** Prerendering moves paint. Parallelising or prefetching moves readiness.
- **Discount windows where the measurement itself changed**, such as sampling rates or a telemetry fix.
- **Report medians and P90** with the run count, and call the results directional unless a real statistical test was done.
- **CPU matters as much as network** on low-end devices. The measure script throttles both, and the README says how to do it by hand in DevTools.

## 8. What "cost" means here

- **The primary cost is the customer's rendering budget:** the device time and serial waiting before the checkout appears and becomes usable. "Lower costs" in this repo means **less work on the customer's critical path**.
- **Infrastructure cost is secondary but real,** so show it:
  - SPA and SSG reuse a CDN;
  - SSR adds a server per request;
  - SSG adds build time, more files and invalidation work.
- **Engineering cost is real too:**
  - two UI definitions;
  - stubs;
  - handoff complexity;
  - the "build time or runtime?" question.
- The "what it costs" panel in the showcase covers all three.

## 9. Success criteria for the repository

1. `pnpm install && pnpm start`, then `http://localhost:8080`, shows all six variants side by side for any market, locale, journey and network profile within 5 minutes of cloning.
2. A visitor can see the visible-vs-usable gap of the SSG wrapper and the server cost of SSR without reading code.
3. `pnpm run measure` reproduces a results table, with run counts and throttling stated.
4. A reader can copy the wrapper pattern into their own Vue or React SPA by following a single project README.
5. The repo runs as a whole through pnpm workspaces, **and** every project installs, builds and tests on its own, both inside the repo (`pnpm -C`) and when copied out (`check-standalone`). `check-sync` proves the SSG projects contain an unchanged copy of their SPA.
6. Nothing in the repo identifies a real company, product, ticket or traffic figure.
7. **Every surface leads back to the creator.** The root README, every project README, every `package.json`, `CITATION.cff` and the showcase point to **Eduardo Aparicio Cardenes** at https://eduardoac.dev, first of all to the project page in its Projects section, then to the January 2027 talk, and to the related talks and articles there. There are no social-network links. All links pass `check-links`.

## 10. Non-goals

- Proving one strategy is "the best". The point is the trade-offs.
- Production-grade payments, auth, or real payment providers.
- SEO tuning of the checkout itself. The demo is about load performance and the handoff.
- Deploying the SSR variants to AWS. They run locally; the infra stack covers the static variants.

## 11. Glossary

- **SSG / prerendering:** rendering HTML at build time per route. Here, "the SSG wrapper" means prerendering added *around* an unchanged SPA.
- **Client upgrade:** the browser-side step that swaps build-time stand-ins for real values before the live render.
- **Stand-in:** a build-time replacement for something that only exists at runtime (user, adapter, SDK, flags).
- **Ready:** the moment the default payment form is mounted with live data and working handlers.
- **Visible / usable:** first meaningful paint of the form (LCP) versus Ready.
- **Host:** the app that embeds the checkout and answers the settings handshake. The showcase plays this role.
