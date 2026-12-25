# Serve prerendered pages per market and locale from CloudFront: an AWS CDK stack

This AWS CDK stack deploys the static checkout variants (two SPAs and two SSG wrappers) to S3 + CloudFront. A **CloudFront Function (viewer request), not Lambda@Edge**, resolves each request's market × locale × journey to the right prerendered file. The SPA is the fallback for anything it doesn't know. The browser URL never changes.

**When to use this:** you already serve an SPA from a CDN and want to add prerendered pages per market, locale and journey, with the same edge logic you test locally, sensible cache policies, and an invalidation that touches only what changed.

## What it deploys

```
viewer ─▶ CloudFront ─▶ CloudFront Function (viewer request) ─▶ cache ─▶ S3 (private, OAC)
          https://dxxxx.cloudfront.net/vue-ssg/deposit?market=pl&locale=pl-PL
                                      └─▶ /vue-ssg/ssg/pl/pl-PL/deposit/index.html
```

- **One private bucket**: S3-managed encryption, TLS only, and no public access. CloudFront reads it through Origin Access Control.
- **The CloudFront Function** is [`src/edge/cloudfront-function.js`](src/edge/cloudfront-function.js), a byte-identical copy of the canonical `contract/edge/cloudfront-function.js`, kept in sync by `scripts/check-sync.ts`. It's the same file the local edge server runs, on the `cloudfront-js-2.0` runtime.
  - The allow-list of markets, locales and journeys is **embedded in the function's code**, generated from `markets.json`, rather than kept in a KeyValueStore. One deploy changes the logic and the list together.
  - It also maps the mock API onto JSON files (`/api/pl/eligibility?journey=deposit` → `/api/pl/eligibility/deposit.json`), because S3 can't key an object by its query string.
- **Cache policies**, per kind of file:

  | Path | Policy | Why |
  |---|---|---|
  | `*/assets/*` | Managed `CachingOptimized`, objects `max-age=31536000, immutable`, no function | Vite hashes every file name, so a file never changes. That includes each locale's translations chunk. |
  | Default (HTML, build reports) | Short TTL (60 s default, 5 min max), objects `max-age=60, must-revalidate` | A release shows up fast. The versioned entry (`index-v1.2.0.html`) never changes; its alias (`index.html`) does. |
  | `/api/*` | Managed `CachingDisabled` | Session data |

  The function rewrites the URI **before** the cache lookup, so the rewritten path is the cache key on its own: no host, query string or cookies in it, and a high hit rate.
- **Deployments.** Each static variant gets two `BucketDeployment`s from one asset (its `dist/`):
  - hashed assets first;
  - then the HTML, which waits for them, so a page never references an asset that isn't there yet.

  `prune: false` keeps earlier versions, so a page still open on the previous version keeps loading its files.
- **Scoped invalidation.** Only the stable aliases are invalidated: `/{variant}/index.html`, `/{variant}/build-report.json`, and each prerendered page's `index.html`. That's 12 paths for an SSG variant and never `/*`. Versioned entries and hashed assets don't need it.
- **The mock API** goes out as JSON files with `no-store`.

**Out of scope: the SSR variants.** `vue-ssr` (Nuxt) and `react-ssr` (Next.js) need a server on every request, such as Lambda, containers or a managed Next.js host. They run locally behind the edge server; this stack covers the static variants. The showcase isn't deployed either: it drives the local edge server's control API. A static copy of the showcase and the four static variants runs on GitHub Pages instead (see the root README, "The static demo on GitHub Pages").

## Run it

```bash
pnpm install
pnpm run build            # tsc --noEmit
pnpm test                 # synthesises the stack in memory and asserts on the template (no AWS credentials)
pnpm exec cdk synth       # the CloudFormation template in cdk.out/ (no AWS credentials)
```

`pnpm exec cdk synth` deploys whatever is built: build the four static projects first (`pnpm run build` at the repo root). A variant that isn't built is skipped with a warning, so synth always works. `distRoot` in [`cdk.json`](cdk.json) says where the projects are (`..` in this repo); outside it, pass `-c distRoot=/path/to/projects`. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

To deploy to your own AWS account (credentials needed, and charges apply):

```bash
pnpm exec cdk bootstrap        # once per account and region
pnpm exec cdk deploy           # prints CheckoutUrl, for example …/vue-ssg/v1.2.0/deposit?market=pl&locale=pl-PL
pnpm exec cdk destroy          # removes the stack and the bucket's files
```

On the CloudFront default domain, the market comes from the demo-only `?market=` parameter. With your own domains, add `checkout.<brand>.{tld}` aliases and a certificate, and the function reads the market from the host, as in production.

## Tests

[`test/static-checkout-stack.test.ts`](test/static-checkout-stack.test.ts) synthesises the stack with fake `dist/` folders and asserts on the template:

- the bucket is private, encrypted and TLS-only;
- the function is the synced edge function, byte for byte, on `cloudfront-js-2.0`;
- it runs on viewer request for HTML and the API, and not for assets;
- the cache policies and their cache keys;
- two deployments per variant, with the right `Cache-Control`, in order;
- invalidation is scoped and never `/*`;
- the mock API is deployed;
- no SSR variant is in the stack;
- synth still works, with warnings, when nothing is built.

No AWS credentials are needed.

## Versions

`aws-cdk-lib` 2.278.0, `aws-cdk` (CLI) 2.1149.0, `constructs` 10.8.1, and TypeScript 6.0.3. Node 24 runs the TypeScript app directly (`"app": "node bin/app.ts"`, type stripping), so there's no `ts-node` or build step. The CDK CLI reports feature flags that aren't configured. The stack doesn't depend on them, and they're left at their defaults.

## How it compares

This is the AWS side of [`edge`](../edge), which runs the same function locally. It deploys:

- the SPAs: [`vue-spa`](../vue-spa), [`react-spa`](../react-spa);
- the SSG wrappers: [`vue-ssg`](../vue-ssg), [`react-ssg`](../react-ssg).

The SSR comparison points, [`vue-ssr`](../vue-ssr) and [`react-ssr`](../react-ssr), stay local.

<!-- links:further-reading -->
## Further reading

- [Read the full write-up on eduardoac.dev](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [How we migrated S3 and CloudFront without customer disruption](https://eduardoac.dev/blog/frontend-infrastructure-at-scale-aws-s3-cloudfront-migration?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Multi-tenant frontend infrastructure on AWS, from console to Terraform](https://eduardoac.dev/speaker/aws-multi-tenant-frontend-migration-from-console-to-terraform?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [From release candidates to continuous deployment](https://eduardoac.dev/blog/from-release-candidates-to-continuous-deployment-player-cashier-journey?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:further-reading -->

<!-- links:author -->
## About the author

Created by [Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs). More talks, articles and the full write-up at [eduardoac.dev](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).
<!-- /links:author -->
