import type { Journey, MethodId } from '@/contract/page-model'

export interface Player {
  id: string
  name: string
  balance: number
  currency: string
  bankAccount: { label: string } | null
}

export interface EligibleMethod {
  id: MethodId
  enabled: boolean
  min: number
  max: number
}

export interface Eligibility {
  market: string
  journey: Journey
  methods: EligibleMethod[]
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`GET ${path} → ${response.status}`)
  return (await response.json()) as T
}

/**
 * Where the static mock API lives, when there is one. The edge server (and in
 * AWS, the CloudFront Function) answers the dynamic routes below. A plain
 * static host can't read a query string, so a site built for one, such as the
 * GitHub Pages demo, marks each page with
 * `<meta name="prerender-pay:api" content="/base/api/">`, and the API becomes a
 * tree of JSON files there: the same layout the AWS deploy uploads. On the
 * server (SSR, prerendering) there's no document, so the routes stay dynamic.
 */
export function staticApiRoot(): string | null {
  if (typeof document === 'undefined') return null
  return document.querySelector<HTMLMetaElement>('meta[name="prerender-pay:api"]')?.content || null
}

export const apiPaths = {
  player: (market: string, root = staticApiRoot()) => (root ? `${root}${market}/player.json` : `/api/${market}/player`),
  eligibility: (market: string, journey: Journey, root = staticApiRoot()) =>
    root ? `${root}${market}/eligibility/${journey}.json` : `/api/${market}/eligibility?journey=${journey}`,
}

export const api = {
  player: (market: string) => getJson<Player>(apiPaths.player(market)),
  eligibility: (market: string, journey: Journey) => getJson<Eligibility>(apiPaths.eligibility(market, journey)),
}
