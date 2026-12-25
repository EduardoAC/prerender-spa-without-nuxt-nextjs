import { describe, expect, test } from 'vitest'
import { classifyResource, createMetricsCollector } from '../../src/contract/metrics'

describe('metrics collector', () => {
  test('classifies resources by type', () => {
    expect(classifyResource({ name: 'http://x/assets/index-abc.js', initiatorType: 'script' })).toBe('script')
    expect(classifyResource({ name: 'http://x/assets/CardForm-abc.js', initiatorType: 'link' })).toBe('script')
    expect(classifyResource({ name: 'http://x/assets/index-abc.css', initiatorType: 'link' })).toBe('css')
    expect(classifyResource({ name: 'http://x/api/pl/player', initiatorType: 'fetch' })).toBe('fetch')
    expect(classifyResource({ name: 'http://x/font.woff2', initiatorType: 'css' })).toBe('font')
  })

  test('side-effect guard: without window it is a no-op (build time, server render)', () => {
    const collector = createMetricsCollector({ variant: 'vue-spa', page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' } })
    expect(() => collector.markReady()).not.toThrow()
    expect(collector.readyCount).toBe(0)
  })
})
