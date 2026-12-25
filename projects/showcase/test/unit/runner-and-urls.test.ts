import { describe, expect, test } from 'vitest'
import { strategyCosts } from '../../src/lib/costs'
import { runPlan, scenarioFor, withTimeout } from '../../src/lib/runner'
import { summarise } from '../../src/lib/stats'
import { siteRoot, variantsFor } from '../../src/lib/site'
import { checkoutUrl, localesFor, staticCheckoutUrl, VARIANTS } from '../../src/lib/variants'

describe('checkout URLs, shaped like production', () => {
  test('market in the host, page in the path after the pinned release, locale in the query, the run id for stale-metrics checks', () => {
    const url = new URL(checkoutUrl(new URL('http://localhost:8080'), 'vue-ssg', { market: 'pl', locale: 'pl-PL', journey: 'deposit' }, 'r1'))
    expect(url.host).toBe('pl.localhost:8080')
    expect(url.pathname).toBe('/vue-ssg/v1.2.0/deposit')
    expect(Object.fromEntries(url.searchParams)).toEqual({ locale: 'pl-PL', run: 'r1' })
  })

  test('over HTTPS (local domains set up), the production host names the market', () => {
    const edge = new URL('https://localhost:8443')
    const url = new URL(checkoutUrl(edge, 'react-ssg', { market: 'br', locale: 'es-ES', journey: 'withdrawal' }, 'r2'))
    expect(url.origin).toBe('https://checkout.prerender-pay.com.br:8443')
    expect(url.pathname).toBe('/react-ssg/v1.2.0/withdrawal')
    expect(new URL(checkoutUrl(new URL('https://localhost'), 'vue-spa', { market: 'pl', locale: 'en-GB', journey: 'deposit' }, 'r3')).host).toBe('checkout.prerender-pay.pl')
  })

  test("the host's per-market flag asks SSG projects for their SPA entry, and only them", () => {
    const edge = new URL('http://localhost:8080')
    const page = { market: 'ro', locale: 'ro-RO', journey: 'withdrawal' as const }
    expect(new URL(checkoutUrl(edge, 'react-ssg', page, 'r', 'spa')).searchParams.get('entry')).toBe('spa')
    // The opt-in start-up scenario is a query parameter; the default chain adds none.
    expect(new URL(checkoutUrl(edge, 'vue-spa', page, 'r', 'ssg', 'serial')).searchParams.get('startup')).toBe('serial')
    expect(new URL(checkoutUrl(edge, 'vue-spa', page, 'r')).searchParams.has('startup')).toBe(false)
    expect(scenarioFor('vue-ssr', 'serial')).toBe('default')
    expect(scenarioFor('react-ssg', 'fixed')).toBe('fixed')
    expect(new URL(checkoutUrl(edge, 'react-spa', page, 'r', 'spa')).searchParams.has('entry')).toBe(false)
    expect(new URL(checkoutUrl(edge, 'react-ssg', page, 'r')).searchParams.has('entry')).toBe(false)
  })

  test('six variants, and locales filtered to the market', () => {
    expect(VARIANTS.map((v) => v.id)).toEqual(['vue-spa', 'vue-ssg', 'vue-ssr', 'react-spa', 'react-ssg', 'react-ssr'])
    expect(localesFor('gr')).toEqual(['el-GR', 'en-GR', 'en-GB', 'es-ES'])
  })
})

describe('the runner', () => {
  test('one variant at a time, every run, in order', async () => {
    const calls: string[] = []
    const results = await runPlan({ variants: ['vue-spa', 'vue-ssg'], runs: 2, profile: 'high-latency', cache: 'cold', hostDelayMs: 0 }, async (variant) => {
      calls.push(variant)
      return null
    }, () => {})
    expect(calls).toEqual(['vue-spa', 'vue-ssg', 'vue-spa', 'vue-ssg'])
    expect(results.map((r) => [r.variant, r.run, r.profile, r.cache])).toContainEqual(['vue-ssg', 2, 'high-latency', 'cold'])
  })

  test('a checkout that never reports times out as null', async () => {
    expect(await withTimeout(new Promise(() => {}), 5)).toBeNull()
  })
})

describe('what it costs', () => {
  test('one panel per strategy, with build facts when there are reports', () => {
    const costs = strategyCosts({ 'vue-ssg': summarise('vue-ssg', []) }, { 'vue-ssg': { variant: 'vue-ssg', version: '1.2.0', strategy: 'ssg', pages: 10, buildMs: 1200, distBytes: 700_000, builtAt: '' } }, { spa: [], ssg: ['vue-ssg'], ssr: [] })
    expect(costs.map((c) => c.strategy)).toEqual(['spa', 'ssg', 'ssr'])
    expect(costs[1]!.lines.find((l) => l.label === 'Pages generated')!.value).toBe('vue: 10')
    expect(costs[1]!.fits).toMatch(/market × locale × journey/)
  })
})

describe('checkout URLs on a static host (GitHub Pages)', () => {
  const site = siteRoot({ origin: 'https://eduardoac.github.io' }, '/prerender-spa-without-nuxt-nextjs/')
  const page = { market: 'pl', locale: 'pl-PL', journey: 'withdrawal' as const }

  test('an SSG project is asked for the prerendered file the CloudFront Function would pick, with the market in the query', () => {
    const url = new URL(staticCheckoutUrl(site, 'vue-ssg', page, 'r1'))
    expect(url.host).toBe('eduardoac.github.io')
    expect(url.pathname).toBe('/prerender-spa-without-nuxt-nextjs/vue-ssg/ssg/pl/pl-PL/withdrawal/')
    expect(Object.fromEntries(url.searchParams)).toEqual({ market: 'pl', locale: 'pl-PL', run: 'r1' })
  })

  test('an SPA, and an SSG project told to use its SPA fallback, get the SPA entry at the page path', () => {
    expect(new URL(staticCheckoutUrl(site, 'react-spa', page, 'r')).pathname).toBe('/prerender-spa-without-nuxt-nextjs/react-spa/withdrawal/')
    expect(new URL(staticCheckoutUrl(site, 'react-ssg', page, 'r', 'spa')).pathname).toBe('/prerender-spa-without-nuxt-nextjs/react-ssg/withdrawal/')
  })

  test('a static host serves the four static variants; the edge serves all six', () => {
    expect(variantsFor(true).map((v) => v.id)).toEqual(['vue-spa', 'vue-ssg', 'react-spa', 'react-ssg'])
    expect(variantsFor(false)).toEqual(VARIANTS)
    expect(siteRoot({ origin: 'http://localhost:8080' }, '/').href).toBe('http://localhost:8080/')
  })
})
