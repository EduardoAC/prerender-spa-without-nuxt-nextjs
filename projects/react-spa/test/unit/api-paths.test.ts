import { afterEach, describe, expect, test, vi } from 'vitest'
import { apiPaths, staticApiRoot } from '../../src/services/api'

afterEach(() => vi.unstubAllGlobals())

const withMeta = (content: string | null) =>
  vi.stubGlobal('document', { querySelector: (selector: string) => (selector === 'meta[name="prerender-pay:api"]' && content !== null ? { content } : null) })

describe('API paths', () => {
  test('without a document (SSR, prerendering) the routes are dynamic', () => {
    expect(staticApiRoot()).toBeNull()
    expect(apiPaths.player('pl')).toBe('/api/pl/player')
    expect(apiPaths.eligibility('pl', 'withdrawal')).toBe('/api/pl/eligibility?journey=withdrawal')
  })

  test('a page with no API meta keeps the dynamic routes the edge answers', () => {
    withMeta(null)
    expect(apiPaths.eligibility('ro', 'deposit')).toBe('/api/ro/eligibility?journey=deposit')
  })

  test('a static host names a tree of JSON files, one per market and journey', () => {
    withMeta('/prerender-spa-without-nuxt-nextjs/api/')
    expect(apiPaths.player('br')).toBe('/prerender-spa-without-nuxt-nextjs/api/br/player.json')
    expect(apiPaths.eligibility('br', 'withdrawal')).toBe('/prerender-spa-without-nuxt-nextjs/api/br/eligibility/withdrawal.json')
  })
})
