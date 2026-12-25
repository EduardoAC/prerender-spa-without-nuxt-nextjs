/**
 * Page model: the one description of "which page is this?" shared by every
 * variant, the prerender build and (re-implemented without imports) the
 * CloudFront Function.
 *
 * The URL is `https://checkout.prerender-pay.pl/deposit?locale=pl-PL`: the market
 * from the host, the page (journey) from the last path segment, the locale
 * from the query. An optional `v1.2.0` segment before the page pins a release
 * (`/v1.2.0/deposit`); without it, the edge serves the current one. Locally,
 * each variant sits under its own prefix: `/vue-ssg/deposit`. The edge rewrites
 * the request to a file, but the browser URL never changes, so every app
 * derives its page model from what the browser shows.
 *
 * Pipeline: normalise → split → validate → canonical path and file.
 *
 * This file is canonical in `contract/` and copied into each project.
 * `scripts/check-sync.ts` fails if a copy drifts.
 */

export type Journey = 'deposit' | 'withdrawal'
export type MethodId = 'instant-transfer' | 'card' | 'e-wallet' | 'bank-transfer'

export interface MarketConfig {
  locales: string[]
  currency: string
  /** Methods per journey, default first. */
  methods: Record<Journey, MethodId[]>
}

export interface MarketsConfig {
  productionHostPattern: string
  localHostPattern: string
  tldToMarket: Record<string, string>
  journeys: Journey[]
  markets: Record<string, MarketConfig>
}

export interface PageModel {
  market: string
  locale: string
  journey: Journey
  /** `1.2.0` from a `/v1.2.0/` segment; null for the current release. */
  version: string | null
}

export interface PageInput {
  /** `checkout.prerender-pay.pl`, `pl.localhost:8080`… */
  host: string
  /** `/vue-ssg/deposit`, `/v1.2.0/deposit` */
  pathname: string
  /** `?locale=pl-PL` */
  search: string
}

export interface NormalisedInput {
  host: string
  pathname: string
  params: Map<string, string>
}

export interface PageCandidate {
  market: string | null
  marketSource: 'host' | 'query' | null
  locale: string | null
  journey: string | null
  version: string | null
}

export type ValidationResult =
  | { ok: true; model: PageModel }
  | { ok: false; reason: 'unknown-market' | 'unknown-locale' | 'unknown-journey' }

const VERSION_SEGMENT = /^v(\d+\.\d+\.\d+)$/

/**
 * The page and the version from the path: `/vue-ssg/v1.2.0/deposit` →
 * `{ journey: 'deposit', version: '1.2.0' }`. The page is the last segment,
 * the version the segment just before it, if it is one.
 */
export function pageFromPath(pathname: string): { journey: string | null; version: string | null } {
  const segments = pathname.split('/').filter(Boolean)
  const last = segments.at(-1)?.toLowerCase() ?? null
  if (!last || VERSION_SEGMENT.test(last)) return { journey: null, version: last ? VERSION_SEGMENT.exec(last)![1]! : null }
  const before = segments.at(-2)?.toLowerCase()
  return { journey: last, version: before ? (VERSION_SEGMENT.exec(before)?.[1] ?? null) : null }
}

/** `PL-pl` → `pl-PL`, `EN-gr` → `en-GR`. */
export function canonicaliseLocale(value: string): string {
  const [lang = '', region = ''] = value.trim().split(/[-_]/)
  return region ? `${lang.toLowerCase()}-${region.toUpperCase()}` : lang.toLowerCase()
}

/** 1. Normalise: lowercase the host without its port, lowercase query keys. */
export function normalise(input: PageInput): NormalisedInput {
  const host = input.host.trim().toLowerCase().replace(/:\d+$/, '')
  const params = new Map<string, string>()
  const query = input.search.startsWith('?') ? input.search.slice(1) : input.search
  for (const [key, value] of new URLSearchParams(query)) {
    if (!params.has(key.toLowerCase())) params.set(key.toLowerCase(), value.trim())
  }
  return { host, pathname: input.pathname || '/', params }
}

/** Resolve the market from the host alone (production TLD, or `{market}.localhost`). */
export function marketFromHost(host: string, config: MarketsConfig): string | null {
  const production = new RegExp(config.productionHostPattern).exec(host)
  if (production?.[1]) return config.tldToMarket[production[1]] ?? null
  const local = new RegExp(config.localHostPattern).exec(host)
  if (local?.[1]) return local[1]
  return null
}

/** 2. Split: pull each dimension out of the normalised input. */
export function split(input: NormalisedInput, config: MarketsConfig): PageCandidate {
  const hostMarket = marketFromHost(input.host, config)
  // Demo-only fallback for CloudFront default domains: `?market=pl`.
  const queryMarket = input.params.get('market')?.toLowerCase() ?? null
  const locale = input.params.get('locale')
  const { journey, version } = pageFromPath(input.pathname)
  return {
    market: hostMarket ?? queryMarket,
    marketSource: hostMarket ? 'host' : queryMarket ? 'query' : null,
    locale: locale ? canonicaliseLocale(locale) : null,
    journey,
    version,
  }
}

/** 3. Validate the candidate against the markets config. */
export function validate(candidate: PageCandidate, config: MarketsConfig): ValidationResult {
  const market = candidate.market ? config.markets[candidate.market] : undefined
  if (!candidate.market || !market) return { ok: false, reason: 'unknown-market' }
  if (!candidate.locale || !market.locales.includes(candidate.locale)) {
    return { ok: false, reason: 'unknown-locale' }
  }
  if (!candidate.journey || !config.journeys.includes(candidate.journey as Journey)) {
    return { ok: false, reason: 'unknown-journey' }
  }
  return {
    ok: true,
    model: {
      market: candidate.market,
      locale: candidate.locale,
      journey: candidate.journey as Journey,
      version: candidate.version,
    },
  }
}

/** 4a. Canonical folder of a prerendered page: `ssg/pl/pl-PL/deposit/`. */
export function canonicalPath(model: Pick<PageModel, 'market' | 'locale' | 'journey'>): string {
  return `ssg/${model.market}/${model.locale}/${model.journey}/`
}

/** 4b. Canonical file: the release's file, or the current release's alias without a version. */
export function canonicalFile(model: PageModel): string {
  return canonicalPath(model) + (model.version ? `index-v${model.version}.html` : 'index.html')
}

/** The whole pipeline. */
export function resolvePageModel(input: PageInput, config: MarketsConfig): ValidationResult {
  return validate(split(normalise(input), config), config)
}

/**
 * Like `resolvePageModel`, but always returns a usable model: an unknown
 * combination falls back to the market's first locale and the deposit
 * journey, the same way the SPA entry handles anything the edge didn't match.
 */
export function resolvePageModelOrDefault(input: PageInput, config: MarketsConfig): PageModel {
  const resolved = resolvePageModel(input, config)
  if (resolved.ok) return resolved.model
  const candidate = split(normalise(input), config)
  const market =
    candidate.market && config.markets[candidate.market] ? candidate.market : Object.keys(config.markets)[0]!
  const marketConfig = config.markets[market]!
  const locale =
    candidate.locale && marketConfig.locales.includes(candidate.locale) ? candidate.locale : marketConfig.locales[0]!
  const journey = config.journeys.includes(candidate.journey as Journey)
    ? (candidate.journey as Journey)
    : config.journeys[0]!
  return { market, locale, journey, version: candidate.version }
}

/** Every market × locale × journey: the routes the prerender build emits. */
export function allPageModels(config: MarketsConfig): Array<Omit<PageModel, 'version'>> {
  const pages: Array<Omit<PageModel, 'version'>> = []
  for (const [market, marketConfig] of Object.entries(config.markets)) {
    for (const locale of marketConfig.locales) {
      for (const journey of config.journeys) pages.push({ market, locale, journey })
    }
  }
  return pages
}

/** Parse a canonical path (`/ssg/pl/pl-PL/deposit/` or `pl/pl-PL/deposit`) back into a model. */
export function pageModelFromCanonicalPath(path: string, config: MarketsConfig): PageModel | null {
  const parts = path.split('/').filter(Boolean)
  const [market, locale, journey] = parts[0] === 'ssg' ? parts.slice(1) : parts
  const result = validate(
    { market: market ?? null, marketSource: null, locale: locale ?? null, journey: journey ?? null, version: null },
    config,
  )
  return result.ok ? result.model : null
}
