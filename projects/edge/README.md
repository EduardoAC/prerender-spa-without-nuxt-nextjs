# Serve prerendered pages per market and locale with a CloudFront Function (edge resolution, no Lambda@Edge)

A **CloudFront Function rewrite (viewer request)** that maps `/{page}?locale=…` on a market domain to the matching prerendered (SSG) file, with the SPA as the fallback. The browser URL never changes. A dependency-free local edge server runs the same function file, so you can try it on your laptop.

**When to use this:** you prerender one page per market × locale × journey and serve them all from one CDN distribution, while keeping a single URL shape for every host app.

```
https://checkout.prerender-pay.pl/deposit?locale=pl-PL
                     │         │             │
                market (host) page (path)  locale
→ /ssg/pl/pl-PL/deposit/index.html             (…/v1.2.0/deposit → index-v1.2.0.html)
```

## How the function resolves a request

[`src/cloudfront-function.js`](src/cloudfront-function.js), written for the `cloudfront-js-2.0` runtime (no imports, one `handler(event)`):

1. **Market from the host**, with a regular expression.
   - Production: `checkout.<brand>.{tld}`, with a TLD → market map: `pl`, `ro`, `gr`, `com.br` → `br`.
   - Local: `{market}.localhost`, or the production hosts over HTTPS ([setup](#production-host-names-on-your-machine-https)).
   - Demo-only fallback: `?market=`, for CloudFront default domains (`d123.cloudfront.net`). The host always wins when it names a market.
2. **Locale** from the `locale` query parameter. It must belong to the market. Input is normalised: `PL-pl`, `pl_PL` → `pl-PL`.
3. **Page** from the last path segment: `deposit` or `withdrawal`. An optional `v1.2.0` segment before it pins a release; without one, it's the current release.
4. **Rewrite** the URI to `/{prefix}/ssg/{market}/{locale}/{page}/index.html`, or `index-v{version}.html` for a pinned release.
   - Any other page path under a static prefix (`/vue-ssg/`, `/react-ssg/`, `/vue-spa/`, `/react-spa/`) goes to that variant's SPA entry, so S3 never answers a page path with a 404.
   - At the root (the production shape), only page paths are rewritten.
   - Paths with a file extension (assets, JSON) are never rewritten.
   - `entry=spa` keeps the SPA entry: that's how the host's per-market flag reaches the edge.
   - **The SPA is always the fallback**, and the answer is a 200, not a 404.
   - The query string is passed through unchanged, because the app still reads it.

### Why a CloudFront Function, not Lambda@Edge

It's a string rewrite. A CloudFront Function runs at every edge location, in under a millisecond, with no origin round trip and no cold start, and costs a fraction of Lambda@Edge. Lambda@Edge is for work that needs the network, the body or more than a few milliseconds: none of that applies here.

### Where the allow-list lives

CloudFront Functions can't read files, so the list of valid market × locale combinations is **embedded in the function code**, between `BEGIN ALLOW-LIST` and `END ALLOW-LIST`. It's generated from `markets.json` by [`scripts/generate-edge-allowlist.ts`](../../scripts/generate-edge-allowlist.ts) at the repo root, and [`test/allow-list.test.ts`](test/allow-list.test.ts) fails if it drifts. A KeyValueStore would let you add a market without redeploying the function. Embedding it means one deploy changes the function and its data together, with nothing to keep in step, which suits a list that changes as rarely as markets do.

## The local edge server

[`src/server.ts`](src/server.ts) plays CloudFront, S3 and the SSR origins on `http://localhost:8080`, using only Node's `http` module:

- It runs **the same function file** on every request, as the viewer-request trigger does.
- It serves static targets (a prefix → a `dist` folder) and proxies SSR targets, per [`edge.config.json`](edge.config.json). Targets that aren't built or running answer with a hint, so the server always starts.
- It serves the **mock API** from `fixtures/`:
  - `GET /api/{market}/player`
  - `GET /api/{market}/eligibility?journey={journey}`
  - `GET /api/flags` and `GET /api/{market}/config`, for the checkouts' opt-in start-up scenarios (`?startup=serial|fixed`). After the round trip, each adds its server's own wait: 120 ms for flags and 20 ms for config ([`src/contract/startup.ts`](src/contract/startup.ts)). The deployed stack doesn't serve these two.

  It answers the API itself, before the function runs. In AWS, the function maps these routes onto static JSON files instead (`/api/pl/eligibility?journey=deposit` → `/api/pl/eligibility/deposit.json`), because S3 can't key an object by its query string. See [`infra`](../infra).
- **Network profiles** add one simulated round trip per request, by where the request goes. A far market has a CDN edge nearby but the origin (the API and the SSR servers, in one region) far away:

  | Profile | Browser → CDN edge (static files, SSR assets) | Browser → origin (API, SSR documents) | SSR server → API (same region) |
  |---|---|---|---|
  | `none` | 0 ms | 0 ms | 0 ms |
  | `low-latency` | ~10 ms | ~20 ms | ~2 ms |
  | `high-latency` | ~20 ms | ~100 ms | ~5 ms |

  So a prerendered page arrives after the edge's round trip, and a server-rendered one after the origin's, plus the server's own API calls. SSR targets list the paths a CDN would cache (`_nuxt/`, `_next/static/`) as `edgeCached` in [`edge.config.json`](edge.config.json). Select a profile with the `x-prerender-pay-profile` cookie, or with `POST /__edge/session {"profile":"high-latency"}`. The showcase uses the session endpoint, because a cookie set on `localhost` never reaches the `{market}.localhost` iframes.
- **Your own round trips:** `POST /__edge/session {"profile":"custom","latency":{"edge":20,"origin":300,"server":5}}`. Each value is clamped to 0–5000 ms.
- **A limited downlink:** add `"downloadKbps":1600` to the session. Every checkout response then shares one link of that speed, so bytes queue behind each other as on a real connection: two files downloading at once take twice as long. The showcase's own files aren't limited, and responses to the SSR servers never are. **Each session POST describes the whole network:** without `downloadKbps` the link is unlimited again, so `measure` and `parity` never inherit a limit left in the showcase.
- **A slow flags service:** add `"flagsWaitMs":3000` to the session, and `GET /api/flags` waits that long (0–10000 ms) instead of 120 ms. Only the checkouts' opt-in serial and fixed start-up chains call it. Like the rest of the session, it's back to normal unless the next POST sets it.
- **Compression, as CloudFront does it.** The distribution in [`infra`](../infra) sets `compress: true`, so the edge compresses too, by the rules in CloudFront's developer guide ("Serving compressed files"):
  - text, JavaScript, JSON, XML and SVG, with a `Content-Length` of 1,000 bytes to 10 MB;
  - brotli when the browser accepts it, otherwise gzip;
  - never a response the origin encoded already (Next.js compresses its own), and never one without a `Content-Length` (a streamed SSR document).

  Static files are compressed once per encoding and kept, as a CDN keeps the compressed object, each with its own ETag. Brotli runs at quality 5, about as fast as gzip. Without this, every checkout downloaded its JavaScript uncompressed, which no production CDN does: the Vue SPA's entry is 220 KB as built and 74 KB on the wire. To see what the bytes cost, turn it off with `"compress":false` in the session or the `x-prerender-pay-compress=off` cookie; the SSR servers are then asked not to compress either. Like the downlink, it's on again unless the next POST says false.
- **Cold or warm:**
  - **Warm:** hashed assets are `immutable`, HTML is `no-cache` with an ETag, and translations are cached for 5 minutes.
  - **Cold** (`x-prerender-pay-cache=cold` cookie, or `"cache":"cold"` in the session): everything is `no-store`.
- It logs every request with its variant, profile (with the custom round trips and the downlink, when set, and "uncompressed" when compression is off), any rewrite and the time taken.
- **Root page paths** (`/deposit`, `/v1.2.0/deposit`) go to `rootCheckout` (`vue-ssg` in [`edge.config.json`](edge.config.json)), as one checkout answers the root of a production distribution. `/` itself stays the showcase.

## Production host names on your machine (HTTPS)

Locally, `{market}.localhost` names the market with no setup: browsers resolve every `*.localhost` to your machine. To try the real URL shape, `https://checkout.prerender-pay.pl/deposit?locale=en-GB`, two things are needed, and both change your machine, so you run them yourself:

1. **Hosts file:** point `checkout.prerender-pay.pl`, `.ro`, `.gr` and `.com.br` at `127.0.0.1`.
2. **A trusted certificate** for those names, `localhost` and `{market}.localhost`, made with [mkcert](https://github.com/FiloSottile/mkcert). Run `mkcert -install` once: it adds mkcert's local CA to your trust store.

[`scripts/setup-local-domains.ts`](scripts/setup-local-domains.ts) checks both and prints what's missing, with the exact lines and a `sudo tee -a /etc/hosts` command. It never edits the hosts file itself.

```bash
pnpm run setup:domains            # check, and print the missing steps
pnpm run setup:domains --certs    # write .certs/cert.pem and .certs/key.pem with mkcert (gitignored)
```

With a certificate in `.certs/` (or the folder in `EDGE_CERTS`), the server also listens on HTTPS: 443, or 8443 when 443 is taken (`HTTPS_PORT` picks one). The same handler answers both, so HTTP on 8080 keeps working. Proxied SSR requests carry `x-forwarded-proto: https`. The showcase, opened on `https://localhost`, then loads each variant from its production host.

```bash
curl 'https://checkout.prerender-pay.pl/deposit?locale=en-GB'             # the root checkout, prerendered
curl 'https://checkout.prerender-pay.com.br/react-ssg/v1.2.0/withdrawal?locale=es-ES'
```

## Run it on its own

```bash
pnpm install
pnpm run build    # tsc --noEmit: type-checks the server and the tests
pnpm test         # function cases (loaded with node:vm) and server behaviour
pnpm start        # http://localhost:8080, mock API only until the variants are built
pnpm run setup:domains   # optional: production host names over HTTPS (see above)
```

The server and the tests are TypeScript that Node 24 runs directly, with no runtime dependencies: `node src/server.ts` works without an install. `typescript` and `@types/node` are dev dependencies, used only for the type-check. The function itself stays JavaScript (`src/cloudfront-function.js`), because that's all the CloudFront Functions runtime runs.

Inside the monorepo: `pnpm -C projects/edge start`, or `pnpm start` at the root to build everything and run the whole demo.

```bash
curl -H 'host: pl.localhost:8080' 'http://127.0.0.1:8080/vue-ssg/v1.2.0/deposit?locale=pl-PL'
curl 'http://127.0.0.1:8080/api/pl/eligibility?journey=deposit'
```

Copied out of the repo, the project still works: the function, the fixtures and the config come with it. Outside the repo, also copy the root `pnpm-workspace.yaml` with its `packages` list narrowed to the project itself (`- .`), so the 30-day release-age gate and the build-script allow-list still apply ([how](../../README.md#run-one-project-on-its-own)).

## How it compares

The edge doesn't render anything. It decides which file the CDN should send, so the prerendered variants ([`vue-ssg`](../vue-ssg), [`react-ssg`](../react-ssg)) can share one URL with their SPAs ([`vue-spa`](../vue-spa), [`react-spa`](../react-spa)). The SSR variants ([`vue-ssr`](../vue-ssr), [`react-ssr`](../react-ssr)) are proxied straight to their servers. [`infra`](../infra) deploys this same function in front of S3, and [`showcase`](../showcase) compares all six variants.

<!-- links:further-reading -->
## Further reading

- [Read the full write-up on eduardoac.dev](https://eduardoac.dev/projects?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [How we migrated S3 and CloudFront without customer disruption](https://eduardoac.dev/blog/frontend-infrastructure-at-scale-aws-s3-cloudfront-migration?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
- [Multi-tenant frontend infrastructure on AWS, from console to Terraform](https://eduardoac.dev/speaker/aws-multi-tenant-frontend-migration-from-console-to-terraform?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs)
<!-- /links:further-reading -->

<!-- links:author -->
## About the author

Created by [Eduardo Aparicio Cardenes](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs). More talks, articles and the full write-up at [eduardoac.dev](https://eduardoac.dev/?utm_source=github&utm_medium=readme&utm_campaign=prerender-spa-without-nuxt-nextjs).
<!-- /links:author -->
