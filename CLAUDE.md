# prerender-spa-without-nuxt-nextjs

**How to prerender an existing Vue or React single-page app (SSG), without migrating to Nuxt or Next.js.**

This is a public, runnable guide. Its audience is engineers searching for things like "SSG without Nuxt", "prerender an existing SPA" or "SPA vs SSG vs SSR performance". It also backs a conference talk, but the repo must stand on its own: **write for a reader who never saw the talk.**

**Read first, in this order:**
1. `docs/PROJECT-BRIEF.md`: what the project is meant to do, the story it tells, what each variant must show, the patterns to build, and how success is judged. This is the baseline. When the plan and the brief disagree, the brief wins, and you raise the conflict.
2. `PLAN.md`: the contracts, milestones and acceptance criteria.
3. `.context/talk-baseline.md`: **local only, gitignored.** The author's talk material distilled: the real case study, numbers, slide map and framing. Use it to make the demo line up with the talk. **Never commit it, and never copy its names, figures or wording into tracked files.**

It runs one fictional multi-market checkout in six ways, so attendees can compare the options side by side:

| Framework | SPA | SSG wrapper around the SPA | SSR |
|---|---|---|---|
| Vue (latest) | `projects/vue-spa` | `projects/vue-ssg` | `projects/vue-ssr` (Nuxt) |
| React (latest) | `projects/react-spa` | `projects/react-ssg` | `projects/react-ssr` (Next.js) |

Alongside those six:

- `projects/edge` serves them through the same edge resolution logic as production.
- `projects/showcase` embeds them side by side and measures them.
- `projects/infra` deploys the static variants to S3 + CloudFront.

The message to protect: **every option is valid and none is free.** The SSG wrapper is worth it when the content is predictable per market × locale × journey.

Read `PLAN.md` for milestones, contracts and acceptance criteria. This file holds the rules that apply to every change.

## Rule 1: pnpm workspaces, every project self-contained

The repo is a **pnpm workspaces** monorepo, so the whole demo installs and runs with one command. **Every project is still self-contained** and works on its own.

- **The root `package.json`:**
  - is `"private": true` and pins pnpm in `"packageManager"`. The workspace list (`projects/*`) and the install settings live in `pnpm-workspace.yaml`;
  - holds orchestration scripts only (see `PLAN.md` M0);
  - has no runtime dependencies. The root orchestration scripts are TypeScript (`scripts/*.ts`) that import only Node built-ins. Node 24 runs them directly. The root's only dev dependencies are `typescript` and `@types/node`, for `pnpm run typecheck`.
  - There's one root `pnpm-lock.yaml`.
- **Supply-chain gate:** `pnpm-workspace.yaml` sets `minimumReleaseAge: 43200` (30 days, in minutes). Setting it explicitly makes it strict: an install that needs a version published less than 30 days ago fails. This covers transitive dependencies too.
  - When you add or upgrade a dependency, pick the newest version that's at least 30 days old.
  - Don't add `minimumReleaseAgeExclude` entries without a reason written in the project README.
  - Dependency build scripts are blocked unless they're listed in `allowBuilds`.
  - `check-standalone` copies these settings into each standalone copy, so the gate holds outside the repo too.
- **As a whole:** `pnpm install`, then `pnpm run build`, `pnpm test`, `pnpm start`. These run every workspace (`pnpm -r --if-present`, one project at a time) and start the full demo on `http://localhost:8080`.
- **Independently, inside the repo:**
  - `pnpm -C projects/vue-ssg run dev`
  - `pnpm -C projects/vue-ssg run build`
  - `pnpm -C projects/vue-ssg test`
- **Independently, outside the repo:** copy `projects/<name>` anywhere, then run `pnpm install && pnpm run build && pnpm test && pnpm run dev`. `scripts/check-standalone.ts` proves this for every project: it copies each one to a temp directory and runs install, build and test there. It runs in `pnpm run verify` and in CI.
- **No cross-project dependencies.**
  - No project lists another project in its dependencies.
  - No relative imports outside the project folder, and no TS path aliases or Vite aliases that point outside it.
  - Never rely on a package that's hoisted to the root `node_modules`. Every package a project imports must be declared in **its own** `package.json`.
  - Each project has its own `tsconfig`, Panda config (generating its own `styled-system/`), test config, README and package scripts: `dev`, `build`, `test`, `test:browser`, `preview` where they apply.
- **Unique package names:** `@prerender-pay/vue-spa`, `@prerender-pay/vue-ssg` and so on, all `"private": true`.
- **Duplication is intentional.** The fixtures, contracts and edge resolver are copied into each project that needs them.
  - Each copy lives in a clearly named folder inside the project (`src/contract/`, `fixtures/`).
  - `scripts/check-sync.ts` at the root verifies that the copies are byte-identical to the canonical copy in `contract/`. Run it in CI.
  - The SSG projects include an **unchanged copy of their SPA's `src/`** in `src/spa/`. `check-sync` proves it's byte-identical to `projects/<fw>-spa/src`. That is the "no rewrite" claim made testable.
- Projects talk to each other only over HTTP and `postMessage`, through the contracts in `PLAN.md`.

- **TypeScript wherever Node allows it.** Node 24 runs `.ts` files directly (type stripping), so scripts, servers and tests are TypeScript, with no build step and no loader. `node scripts/x.ts` works without an install.
  - The code must stay erasable: no enums, no namespaces, no parameter properties. Use `import type` for types, and `.ts` extensions in relative imports.
  - Each project's type-check (`tsc` / `vue-tsc` / `nuxt typecheck`, part of `build`) covers its `scripts/` too.
  - Keep JavaScript only where the runtime requires it:
    - `cloudfront-function.js`: the CloudFront Functions runtime runs JavaScript only;
    - `postcss.config.cjs`: loaded by PostCSS and Next.js;
    - `client-only-stub-loader.cjs`: a Turbopack (webpack-style) loader.
  - Generated outputs such as `entry-server.mjs` and `.output/server/index.mjs` aren't source.

## Rule 2: commits

- Commit messages are **one line**, imperative, with no prefix noise. For example: `Add Vue SPA checkout with runtime market resolution`.
- **Every commit is a working state.** Before each commit, the touched project must pass `pnpm -C <project> run build` and `pnpm -C <project> test`, and `node scripts/check-sync.ts` must pass.
  - Never commit partial logic, TODO stubs that break a flow, failing tests or skipped tests.
- Build **one project at a time**, in the order of `PLAN.md`, **in a single continuous run**. Don't stop between milestones for approval. Finish a project, meaning it's green, its README is written and it's committed, then start the next.
- **Keep `.context/PROGRESS.md` up to date (local only).** After every commit, record the milestone, its status, the commit hash, and any deviations and why. If a session ends or the context is reset, resume from this file and `git log`.
- **Only stop for something truly blocking,** such as a missing credential or a contradiction between the brief and the plan. Otherwise pick the safest reasonable option, note it in `PROGRESS.md` and the project README, and carry on.
- Group commits so each one delivers something usable. Prefer a few meaningful commits per project over many tiny ones.
- Never rewrite pushed history.

## Rule 3: styling with Park UI only

- UI comes from **Park UI** (built on Ark UI, using Panda CSS) and its theme.
  - **No custom CSS files, no inline `style`, no ad-hoc `css({...})` for look and feel.**
  - Layout is allowed only through Panda patterns (`Stack`, `HStack`, `Grid`, `Container`, `Box` with token props). Every value must be a token, never a raw px or hex value.
- **React:** add components with the Park UI CLI (`pnpm dlx @park-ui/cli init`, then `pnpm dlx @park-ui/cli add button field input radio-card-group card heading text badge skeleton spinner alert table tabs segment-group`). Components are copied into `src/components/ui`. Commit them as generated.
- **Vue:** as of 25 Dec 2026 the upstream Park UI repo ships almost no Vue components (only `badge`), and the CLI registry serves React and Solid only.
  - Use **Ark UI Vue** components styled by the **Park UI Panda recipes and theme**.
  - Bring in the theme and recipes with the CLI `init` (or copy them from the MIT-licensed upstream `packages/preset`, with attribution in the project README).
  - Write thin wrapper components in `src/components/ui`. Each wrapper only applies the Park UI recipe class to the Ark UI part.
- Version check: the upstream repo pins Panda **1.8.1** and Ark UI **5.30.0**, while npm has Panda 2.8.0 and Ark UI 5.40.3.
  - Verify that the Park UI theme works with the version you pick, pin it exactly, and write the reason in the project README.
- Every variant must render **the same UI from the same components and theme**, so the comparison is fair. Only the rendering strategy differs.

## Rule 4: make it findable (SEO)

- The repo, root README and every project README lead with the problem people search for, not the talk. For example: "Add SSG to an existing Vue SPA with vite-ssg, no Nuxt".
- Use plain keywords naturally in headings and first paragraphs: static site generation, SSG, prerendering, existing SPA, without Nuxt, without Next.js, Vue, React, vite-ssg, SSR comparison, LCP, Core Web Vitals, CloudFront Functions, edge.
- **The talk is named in two places only:** a short callout near the top of the root README, and the "Background" section. Keep it out of repo, folder and package names and out of headings. (Author attribution is different: it appears everywhere, see Rule 6.)
- Project and package names describe what they are: `vue-spa`, `vue-ssg`, `vue-ssr`, `react-spa`, `react-ssg`, `react-ssr`, `edge`, `showcase`, `infra`.
- Each project README opens with a one-sentence answer and a "when to use this" line. It ends with "how it compares" and links to the other variants.

## Rule 5: confidentiality

The demo is public and **fictional**.

- No code, names, logos, ticket IDs, internal URLs, traffic figures or market shares from any real employer or client. The specific names to avoid are listed in `.context/talk-baseline.md`.
- The brand is **Prerender Pay**, its market hosts are `checkout.prerender-pay.{tld}`, and its packages are `@prerender-pay/*`. Payment methods are generic: `instant-transfer`, `card`, `e-wallet`, `bank-transfer`.
- The leak scan allows no exception for the brand or the hosts: only the exact URL of the author's continuous-deployment article.
- Never use real payment-scheme brand names.
- The patterns in `docs/PROJECT-BRIEF.md` (handshake, client upgrade, stand-ins, edge resolution) are re-implemented from scratch.
- Before every commit, run `git diff --cached` and check for the names listed in `.context/talk-baseline.md`. Never stage `.context/`.

## Rule 6: always lead back to the creator (eduardoac.dev)

This repo builds the author's authority on the topic. Every surface points readers back to **Eduardo Aparicio Cardenes** and **https://eduardoac.dev**, including the talk and the related content there.

- **The destination is the website, never social profiles.** Don't link LinkedIn or other social networks anywhere in the repo.
- **The project's home** is its own page in the Projects section: **https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs**. It's the primary call to action ("Read the full write-up"), the `homepage` of every package, and the GitHub repo's Website field.

- **One source of truth for links:** `contract/links.json` (see `PLAN.md` §0.7). It's copied into each project and kept in sync by `check-sync`. Never hard-code a URL that isn't in that file.
- **Root README:**
  - an author line directly under the H1: `By [Eduardo Aparicio Cardenes](https://eduardoac.dev)`;
  - a "Read the full write-up" link to the project page, in the first screen;
  - a talk callout in the first screen (event, date, links to the talk page on eduardoac.dev and on guild.host);
  - an "About the author" section;
  - a "Further reading on eduardoac.dev" section, linking the related talks and articles from `links.json`.
- **Every project README** ends with the same two short sections: "Further reading" (only the links relevant to that project, from the per-project map in `PLAN.md` §0.7) and "About the author" (one line plus the eduardoac.dev link).
- **Every `package.json`:** `"author": { "name": "Eduardo Aparicio Cardenes", "url": "https://eduardoac.dev" }`, and `"homepage": "https://eduardoac.dev/projects/prerender-spa-without-nuxt-nextjs"` (`project.page` in `links.json`).
- **`CITATION.cff`** at the root, with the author, `website: https://eduardoac.dev` and the repo URL, so GitHub shows "Cite this repository".
- **Showcase:**
  - a footer reading "Created by Eduardo Aparicio Cardenes · eduardoac.dev";
  - an "About this demo" panel linking the talk and the related articles;
  - in its HTML head: `<meta name="author">`, `<link rel="author" href="https://eduardoac.dev/about">`, and JSON-LD `SoftwareSourceCode` with `author` as a `Person` (`url` eduardoac.dev, `sameAs` the GitHub profile only).
  - The primary call to action is "Read the full write-up on eduardoac.dev", linking to the project page.
- **The six measured variants** carry only `<meta name="author">`. No visible links inside the checkout, so the measurements stay identical across variants.
- **Link text stays neutral and keyword-led,** for example "How we migrated S3 and CloudFront without customer disruption". Never repeat employer or product names from article titles (see Rule 5).
- **Analytics:** links from READMEs and the showcase carry `?utm_source=github&utm_medium=<readme|showcase>&utm_campaign=prerender-spa-without-nuxt-nextjs`, so traffic is attributable in GA4. The `author` and `homepage` fields and `CITATION.cff` use clean URLs.
- **No dead links:** `scripts/check-links.ts` requests every URL in `links.json` and fails on non-200 responses. URLs marked `"pending": true` are skipped, and the README links to their `fallback` instead until the page exists. Run it in CI.

## Versions pinned (25 Dec 2026, each at least 30 days old)

`pnpm 12.23.0`, `vue 3.5.46`, `vue-router 5.5.1`, `pinia 4.1.0`, `vite 8.3.8`, `vite-ssg 28.3.0`, `nuxt 4.7.0`, `react 19.3.1`, `next 16.4.6`, `vitest 5.1.2` (with `@vitest/browser-playwright`), `playwright 1.65.1`, `@ark-ui/vue` / `@ark-ui/react 5.40.1`, `@pandacss/dev 1.12.3`, `aws-cdk-lib 2.278.0`, `aws-cdk 2.1149.0`.

- Use the newest version that's at least 30 days old at the time you install, and pin exact versions in each project. `minimumReleaseAge` enforces this.
- If a newer major breaks something, pin the last working version and say why in that project's README.

## Verification

- For each project: `pnpm -C projects/<name> run build && pnpm -C projects/<name> test`. Use `pnpm -C projects/<name> run test:browser` for browser-mode suites (Vitest Browser Mode with Playwright Chromium, run against the **built** output). Install the browser once with `pnpm -C projects/vue-spa exec playwright install chromium`.
- At the root, `pnpm run verify` runs:
  - the root type-check (`pnpm run typecheck`);
  - every workspace's build and tests;
  - `check-sync`, `check-standalone` and `check-links`;
  - the leak scan from `.context/talk-baseline.md`.
- Before calling a milestone done, run it through the edge server and open it in the showcase. Check that the metrics arrive.

## Local context (not for publication)

- `.context/` is gitignored and must stay that way. It holds:
  - `talk-baseline.md`: the talk material, distilled;
  - `KICKOFF-PROMPT.md`: the prompt that started this work.
- The author's full talk folder on this Mac is listed in `.context/talk-baseline.md`. Read it only when the baseline doesn't answer a question, and never read its PRIVATE subfolder.
