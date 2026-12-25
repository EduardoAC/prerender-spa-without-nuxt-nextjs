import { describe, expect, test } from 'vitest'
import { cell, COMPARED, compareResults, type ResultsFile, settingsDiffer } from '../../scripts/compare-report.ts'
import type { VariantSummary } from '../../src/lib/stats'


const summary = (variant: string, lcp: number, lcpP90: number): VariantSummary => ({
  variant,
  runs: 20,
  failed: 0,
  timings: { ttfb: { median: 20, p90: 22 }, fcp: { median: lcp, p90: lcpP90 }, lcp: { median: lcp, p90: lcpP90 }, ready: { median: 2000, p90: 2050 } },
  requests: { html: 1, js: 3, css: 1, json: 2, other: 0, total: 7 },
  transferKb: { html: 1, js: 200, css: 60, json: 1, other: 0, total: 262 },
  serverTimingMs: null,
  visibleToUsableMs: 0,
  stages: {},
})

// Self-contained: the standalone copy of this project has no results/ folder.
const VARIANTS = ['vue-spa', 'vue-ssg', 'vue-ssr', 'react-spa', 'react-ssg', 'react-ssr']
const PAGES = ['br', 'pl', 'ro', 'gr'].map((market) => ({ market, locale: 'x', journey: 'deposit' }))
const run = (date: string, lcp: number): ResultsFile => ({
  settings: { date, runs: 5, cpu: 4, network: 'slow-4g', profile: 'none', cache: 'cold', pages: PAGES, variants: VARIANTS },
  summaries: VARIANTS.map((variant) => summary(variant, lcp, lcp + 20)),
})
const load = (date: string) => run(date, date.endsWith('1313') ? 1000 : 1100)

describe('comparing two measure runs', () => {
  test('two runs with the same settings: no warning, one row per variant, with deltas', () => {
    const report = compareResults(load('2026-12-25T1313'), load('2026-12-25T1406'))
    expect(report).toMatch(/^# Compare 2026-12-25T1313 → 2026-12-25T1406/)
    expect(report).toContain('Same settings in both runs: 5 run(s)')
    for (const variant of ['vue-spa', 'vue-ssg', 'vue-ssr', 'react-spa', 'react-ssg', 'react-ssr']) expect(report).toMatch(new RegExp(`^\\| ${variant} \\| 20 → 20 \\|`, 'm'))
  })

  test('different settings are named, so you compare like with like', () => {
    const a = load('2026-12-25T1406').settings
    expect(settingsDiffer(a, { ...a, profile: 'high-latency', network: 'slow-4g-bandwidth' })).toEqual(['network: slow-4g → slow-4g-bandwidth', 'profile: none → high-latency'])
    expect(settingsDiffer(a, { ...a, pages: a.pages.slice(1) })).toEqual(['pages: 4 page(s) → 3 page(s)'])
    expect(settingsDiffer(a, a)).toEqual([])
  })

  test('a different start-up scenario is the change being compared, not a warning', () => {
    const before = load('2026-12-25T1313')
    const after = { ...load('2026-12-25T1406'), settings: { ...load('2026-12-25T1406').settings, startup: 'serial' } }
    const report = compareResults(before, after)
    expect(report).toContain('The start-up scenario changed: default → serial')
    expect(report).not.toContain('differ in more than your change')
  })

  test('a slow flags service is named with the scenario', () => {
    const before = { ...load('2026-12-25T1406'), settings: { ...load('2026-12-25T1406').settings, startup: 'serial' } }
    const after = { ...load('2026-12-25T1406'), settings: { ...load('2026-12-25T1406').settings, startup: 'serial', flagsWaitMs: 3000 } }
    expect(compareResults(before, after)).toContain('The start-up scenario changed: serial → serial (flags 3000 ms)')
  })

  test('a change inside the runs’ own spread is marked ≈, a bigger one is not', () => {
    const lcp = COMPARED[0]!
    expect(cell(lcp, summary('vue-ssg', 1000, 1040), summary('vue-ssg', 1020, 1050))).toBe('1000 → 1020 ms (+20, +2%) ≈')
    expect(cell(lcp, summary('vue-ssg', 2000, 2040), summary('vue-ssg', 1000, 1030))).toBe('2000 → 1000 ms (-1000, -50%)')
    expect(cell(lcp, summary('vue-ssg', 1000.4, 1040), summary('vue-ssg', 1000.2, 1050))).toBe('1000 ms (no change)')
    expect(cell(COMPARED[3]!, summary('vue-ssg', 1000, 1040), summary('vue-ssg', 1000, 1040))).toBe('200 KB (no change)')
  })

  test('a variant in only one run shows a dash', () => {
    const only = compareResults(
      { settings: load('2026-12-25T1406').settings, summaries: [summary('vue-spa', 2000, 2050)] },
      { settings: load('2026-12-25T1406').settings, summaries: [summary('vue-spa', 1900, 1950), summary('vue-ssg', 1000, 1050)] },
    )
    expect(only).toMatch(/^\| vue-ssg \| — → 20 \| — → 1000 \|/m)
  })
})
