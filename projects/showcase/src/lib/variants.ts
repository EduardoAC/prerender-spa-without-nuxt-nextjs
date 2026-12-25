// The six measured variants, and how to address one through the edge.
import markets from '../contract/markets.json'
import { canonicalPath, type Journey, type MarketsConfig } from '../contract/page-model'
import type { StartupScenario } from '../contract/startup'

export const MARKETS = markets as MarketsConfig
/** Every variant ships the same version (see each project's package.json). */
export const CHECKOUT_VERSION = '1.2.0'

export type Framework = 'vue' | 'react'
export type Strategy = 'spa' | 'ssg' | 'ssr'

export interface Variant {
  id: string
  framework: Framework
  strategy: Strategy
  label: string
  /** How it's built, in a few words. */
  how: string
}

export const VARIANTS: Variant[] = [
  { id: 'vue-spa', framework: 'vue', strategy: 'spa', label: 'Vue SPA', how: 'Vite, runtime start-up chain' },
  { id: 'vue-ssg', framework: 'vue', strategy: 'ssg', label: 'Vue SSG wrapper', how: 'vite-ssg around the unchanged SPA' },
  { id: 'vue-ssr', framework: 'vue', strategy: 'ssr', label: 'Vue SSR (Nuxt)', how: 'Nuxt 4, rendered per request' },
  { id: 'react-spa', framework: 'react', strategy: 'spa', label: 'React SPA', how: 'Vite, runtime start-up chain' },
  { id: 'react-ssg', framework: 'react', strategy: 'ssg', label: 'React SSG wrapper', how: 'prerender script around the unchanged SPA' },
  { id: 'react-ssr', framework: 'react', strategy: 'ssr', label: 'React SSR (Next.js)', how: 'Next.js App Router, rendered per request' },
]

export const variantById = (id: string): Variant => {
  const variant = VARIANTS.find((candidate) => candidate.id === id)
  if (!variant) throw new Error(`Unknown variant ${id}`)
  return variant
}

export interface PageChoice {
  market: string
  locale: string
  journey: Journey
}

/** The locales a market allows, for the locale control. */
export const localesFor = (market: string): string[] => MARKETS.markets[market]?.locales ?? []

/**
 * The host that names a market. Over HTTPS (local domains set up with
 * `pnpm run setup:domains`) it's the production host, checkout.prerender-pay.{tld};
 * over plain HTTP it's {market}.localhost, which needs no setup.
 */
export function marketHost(edge: URL, market: string): string {
  if (edge.protocol === 'https:') {
    const tld = Object.entries(MARKETS.tldToMarket).find(([, id]) => id === market)?.[0]
    if (tld) return `checkout.prerender-pay.${tld}`
  }
  return `${market}.${edge.hostname}`
}

/**
 * The checkout URL, shaped like production: the market in the host, the page
 * in the path after the pinned release (`/vue-ssg/v1.2.0/deposit`), the locale
 * in the query, and the edge decides which file answers. `run` tags the run,
 * so stale metrics can be ignored. `startup` picks an opt-in start-up scenario.
 */
export function checkoutUrl(edge: URL, variant: string, page: PageChoice, run: string, entry: 'ssg' | 'spa' = 'ssg', startup: StartupScenario = 'default'): string {
  const url = new URL(`/${variant}/v${CHECKOUT_VERSION}/${page.journey}`, edge)
  url.hostname = marketHost(edge, page.market)
  url.searchParams.set('locale', page.locale)
  url.searchParams.set('run', run)
  // The host's per-market flag: ask an SSG project for its SPA entry instead.
  if (entry === 'spa' && variantById(variant).strategy === 'ssg') url.searchParams.set('entry', 'spa')
  // The opt-in start-up scenario (contract/startup.ts). The SPAs and SSG wrappers read it; SSR ignores it.
  if (startup !== 'default') url.searchParams.set('startup', startup)
  return url.toString()
}

/**
 * The checkout URL on a static host (the GitHub Pages build). Nothing rewrites
 * a request there, so the showcase asks for the file the CloudFront Function
 * would have picked: an SSG project's prerendered page
 * (`/vue-ssg/ssg/pl/pl-PL/deposit/`), or for an SPA, and for an SSG project's SPA
 * fallback, the copy of the SPA entry at the page path (`/vue-spa/deposit/`).
 * One host serves every market, so the market goes in the query, as on a
 * CloudFront default domain. The current release answers: there's no pinned one.
 */
export function staticCheckoutUrl(site: URL, variant: string, page: PageChoice, run: string, entry: 'ssg' | 'spa' = 'ssg'): string {
  const prerendered = variantById(variant).strategy === 'ssg' && entry === 'ssg'
  const url = new URL(prerendered ? `${variant}/${canonicalPath(page)}` : `${variant}/${page.journey}/`, site)
  url.searchParams.set('market', page.market)
  url.searchParams.set('locale', page.locale)
  url.searchParams.set('run', run)
  return url.toString()
}
