import { describe, expect, test } from 'vitest'
import { NETWORKS, pageList, parseOptions, toMarkdown } from '../../scripts/measure-report.ts'
import markets from '../../src/contract/markets.json'
import { summarise } from '../../src/lib/stats'

describe('measurement options', () => {
  test('defaults: 5 cold runs, 4× CPU, slow 4G bandwidth, latency from the edge per destination, every variant', () => {
    expect(parseOptions([])).toMatchObject({ runs: 5, cpu: 4, network: 'slow-4g-bandwidth', profile: 'high-latency', cache: 'cold', startup: 'default', pages: 'markets' })
    expect(parseOptions(['--startup', 'serial']).startup).toBe('serial')
    expect(parseOptions([]).flagsWaitMs).toBeNull()
    expect(parseOptions(['--startup', 'fixed', '--flags-wait', '3000']).flagsWaitMs).toBe(3000)
    expect(parseOptions([]).variants).toHaveLength(6)
    expect(NETWORKS['slow-4g']).toMatchObject({ latency: 150 })
    // The default leaves latency to the edge, so static and SSR documents pay different round trips.
    expect(NETWORKS['slow-4g-bandwidth']).toMatchObject({ latency: 0, downloadThroughput: NETWORKS['slow-4g']!.downloadThroughput })
  })

  test('rejects what it would silently get wrong', () => {
    expect(() => parseOptions(['--runs', '0'])).toThrow(/runs/)
    expect(() => parseOptions(['--network', '5g'])).toThrow(/network/)
    expect(() => parseOptions(['--profile', 'far'])).toThrow(/profile/)
    expect(() => parseOptions(['--variants', 'angular-ssg'])).toThrow(/Unknown/)
    expect(() => parseOptions(['--startup', 'fast'])).toThrow(/startup/)
    expect(() => parseOptions(['--startup', 'serial', '--flags-wait', '20000'])).toThrow(/flags-wait/)
    expect(() => parseOptions(['--flags-wait', '3000'])).toThrow(/needs --startup/)
  })
})

describe('pages', () => {
  test('one deposit page per market, every page, or an explicit list', () => {
    expect(pageList('markets', markets)).toHaveLength(4)
    expect(pageList('all', markets)).toHaveLength(26)
    expect(pageList('gr/en-GR/withdrawal', markets)).toEqual([{ market: 'gr', locale: 'en-GR', journey: 'withdrawal' }])
    expect(() => pageList('pl/pt-BR/deposit', markets)).toThrow(/Not a page/)
  })
})

describe('the Markdown report', () => {
  test('states its settings and has one row per variant', () => {
    const page = { market: 'pl', locale: 'pl-PL', journey: 'deposit' }
    const markdown = toMarkdown({
      settings: { date: '2026-12-25T1200', runs: 3, cpu: 4, network: 'slow-4g', profile: 'none', cache: 'cold', pages: [page] },
      environment: { chromium: '140', node: '24', platform: 'darwin-arm64' },
      summaries: [summarise('vue-ssg', [])],
      pageSummaries: [{ page, byVariant: {} }],
      labels: { 'vue-ssg': 'Vue SSG wrapper' },
    })
    expect(markdown).toContain('CPU 4× slowdown, network `slow-4g`')
    expect(markdown).toContain('| Vue SSG wrapper | 0/0 |')
    expect(markdown).not.toContain('Per page')
    // No stages reported, so no start-up chain table.
    expect(markdown).not.toContain('The start-up chain')
  })
})

describe('the start-up chain in the report', () => {
  test('one row per stage reported, between TTFB and LCP, with a dash where a variant has no such stage', () => {
    const page = { market: 'pl', locale: 'pl-PL', journey: 'deposit' }
    const summary = (variant: string, stages: Record<string, number>) => ({ ...summarise(variant, []), stages })
    const markdown = toMarkdown({
      settings: { date: '2026-12-25T1200', runs: 1, cpu: 4, network: 'slow-4g', profile: 'none', cache: 'cold', pages: [page] },
      environment: { chromium: '140', node: '24', platform: 'darwin-arm64' },
      summaries: [summary('vue-ssg', { 'upgrade:start': 750, ready: 1900 }), summary('vue-ssr', { hydrated: 2300, ready: 2400 })],
      pageSummaries: [{ page, byVariant: {} }],
      labels: {},
    })
    expect(markdown).toContain('## The start-up chain')
    expect(markdown).toContain('| Client upgrade starts (SSG) | 750 | — |')
    expect(markdown).toContain('| Hydrated (SSR) | — | 2300 |')
    expect(markdown.indexOf('| TTFB (first byte)')).toBeLessThan(markdown.indexOf('| Client upgrade starts'))
    expect(markdown.indexOf('| Ready: the form is usable')).toBeLessThan(markdown.indexOf('| LCP (visible)'))
  })
})
