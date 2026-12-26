// Where this showcase runs. Locally, the edge server serves it at / and owns
// the network: latency, bandwidth, cache mode and its control API. The GitHub
// Pages build (scripts/build-pages.ts at the repo root) is plain files on a
// CDN, under the repository's path: no edge server, so no network profiles,
// no SSR variants and no lab server (the lab runs in the browser there, see
// browser-lab.ts). The checkouts load over the reader's own network.
import { VARIANTS, type Variant } from './variants'

export const STATIC_SITE: boolean = import.meta.env.VITE_STATIC_SITE === 'pages'

/** The site's root: `/` behind the edge, `/{repo}/` on GitHub Pages. */
export const siteRoot = (location: { origin: string }, base: string = import.meta.env.BASE_URL): URL => new URL(base, location.origin)

/** The variants a site can serve: all six behind the edge, the four static ones on a static host. */
export const variantsFor = (staticSite: boolean): Variant[] => (staticSite ? VARIANTS.filter((v) => v.strategy !== 'ssr') : VARIANTS)
