import { describe, expect, test } from 'vitest'
import type { MetricsMessage } from '../../src/contract/metrics'
import { median, p90, parseResultKey, percentile, resultKey, type RunResult, summarise, toCsv } from '../../src/lib/stats'

const byType = (script: number, fetch = 0) => ({ document: 1000, script, css: 500, fetch, font: 0, img: 0, other: 0 })
function message(variant: string, ready: number, lcp: number | null, extra: Partial<MetricsMessage['metrics']> = {}): MetricsMessage {
  return {
    type: 'prerender-pay:metrics',
    variant,
    runId: 'r',
    page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' },
    metrics: {
      ttfb: 10, fcp: 20, lcp, ready, readyFromHostStart: ready + 5,
      requests: { total: 6, byType: { document: 1, script: 3, css: 1, fetch: 1, font: 0, img: 0, other: 0 } },
      transferBytes: { total: 1500 + 2048, byType: byType(2048) },
      decodedBytes: { total: 0, byType: byType(0) },
      htmlBytes: 1000, jsFiles: 3, jsBytes: 2048, ...extra,
    },
  }
}
const result = (variant: string, run: number, m: MetricsMessage | null): RunResult => ({ variant, run, runId: `${variant}-${run}`, profile: 'none', cache: 'warm', hostDelayMs: 0, message: m })

describe('percentiles (nearest rank: every value reported was measured)', () => {
  test('median and P90', () => {
    const values = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6]
    expect(median(values)).toBe(5)
    expect(p90(values)).toBe(9)
    expect(percentile([42], 90)).toBe(42)
    expect(median([])).toBeNull()
  })
})

describe('per-variant summary', () => {
  test('timings, the visible → usable gap, server time, failed runs', () => {
    const results = [
      result('vue-ssg', 1, message('vue-ssg', 300, 100)),
      result('vue-ssg', 2, message('vue-ssg', 500, 120)),
      result('vue-ssg', 3, null),
      result('vue-ssr', 1, message('vue-ssr', 200, 150, { serverTimingMs: 40 })),
    ]
    const ssg = summarise('vue-ssg', results)
    expect(ssg).toMatchObject({ runs: 3, failed: 1, visibleToUsableMs: 200, serverTimingMs: null })
    expect(ssg.timings.ready).toEqual({ median: 300, p90: 500 })
    expect(ssg.requests).toMatchObject({ total: 6, js: 3, json: 1, html: 1 })
    expect(ssg.transferKb.js).toBe(2)
    expect(summarise('vue-ssr', results).serverTimingMs).toBe(40)
  })

  test('an SPA that is usable before its LCP has no gap, not a negative one', () => {
    expect(summarise('vue-spa', [result('vue-spa', 1, message('vue-spa', 300, 320))]).visibleToUsableMs).toBe(0)
  })

  test('no LCP (a hidden tab) leaves the gap unknown', () => {
    expect(summarise('vue-spa', [result('vue-spa', 1, message('vue-spa', 300, null))]).visibleToUsableMs).toBeNull()
  })
})

describe('SPA fallback rows', () => {
  test("an SSG project's SPA entry is summarised apart from its prerendered entry", () => {
    const fallback = { ...result('vue-ssg', 1, message('vue-ssg', 400, 400)), entry: 'spa' as const }
    const prerendered = { ...result('vue-ssg', 2, message('vue-ssg', 300, 100)), entry: 'ssg' as const }
    expect(resultKey(fallback)).toBe('vue-ssg+spa')
    expect(resultKey(prerendered)).toBe('vue-ssg')
    expect(summarise('vue-ssg', [fallback, prerendered]).runs).toBe(1)
    expect(resultKey({ variant: 'vue-spa', entry: 'spa' })).toBe('vue-spa')
  })

  test('each opt-in start-up scenario is its own row; the default chain keeps the plain key', () => {
    expect(resultKey({ variant: 'vue-spa', entry: 'spa', startup: 'serial' })).toBe('vue-spa~serial')
    expect(resultKey({ variant: 'vue-ssg', entry: 'spa', startup: 'fixed' })).toBe('vue-ssg+spa~fixed')
    expect(resultKey({ variant: 'vue-spa', entry: 'spa', startup: 'default' })).toBe('vue-spa')
    expect(parseResultKey('vue-ssg+spa~fixed')).toEqual({ variant: 'vue-ssg', spaEntry: true, startup: 'fixed', order: 'sequential' })
    expect(parseResultKey('react-spa')).toEqual({ variant: 'react-spa', spaEntry: false, startup: 'default', order: 'sequential' })
  })

  test('runs started together get their own row, apart from runs loaded alone', () => {
    const together = { ...result('vue-spa', 1, message('vue-spa', 900, 500)), order: 'concurrent' as const }
    const alone = { ...result('vue-spa', 2, message('vue-spa', 700, 400)), order: 'sequential' as const }
    expect(resultKey(together)).toBe('vue-spa@concurrent')
    expect(resultKey(alone)).toBe('vue-spa')
    expect(resultKey({ variant: 'vue-ssg', entry: 'spa', startup: 'serial', order: 'concurrent' })).toBe('vue-ssg+spa~serial@concurrent')
    expect(parseResultKey('vue-ssg+spa~serial@concurrent')).toEqual({ variant: 'vue-ssg', spaEntry: true, startup: 'serial', order: 'concurrent' })
    expect(summarise('vue-spa@concurrent', [together, alone]).timings.ready.median).toBe(900)
  })
})

describe('CSV export', () => {
  test('one row per run, with a header, and empty cells for a failed run', () => {
    const csv = toCsv([result('react-ssg', 1, message('react-ssg', 300.456, 100)), result('react-ssg', 2, null)])
    const [header, first, second] = csv.trim().split('\n')
    expect(header!.split(',').slice(0, 5)).toEqual(['variant', 'entry', 'run', 'profile', 'cache'])
    expect(first).toContain('react-ssg,,1,none,warm,0,default,sequential,pl,pl-PL,deposit,10,20,100,300.5')
    expect(second).toBe('react-ssg,,2,none,warm,0,default,sequential' + ','.repeat(19))
  })
})

describe('the start-up chain', () => {
  test('collectStages keeps the first prerender-pay mark of each stage and ignores other marks', async () => {
    const { collectStages } = await import('../../src/contract/metrics')
    expect(
      collectStages([
        { name: 'prerender-pay:bootstrap', startTime: 101.26 },
        { name: 'other-lib:mark', startTime: 5 },
        { name: 'prerender-pay:handshake:end', startTime: 300 },
        { name: 'prerender-pay:handshake:end', startTime: 900 },
      ]),
    ).toEqual({ bootstrap: 101.3, 'handshake:end': 300 })
  })

  test('summarise reports the median per stage, and only the stages a variant marked', () => {
    const runs = [400, 500, 600].map((end, i) => result('vue-ssg', i, message('vue-ssg', 1000, 700, { stages: { 'handshake:end': end, ready: 1000 } })))
    expect(summarise('vue-ssg', runs).stages).toEqual({ 'handshake:end': 500, ready: 1000 })
    expect(summarise('vue-spa', [result('vue-spa', 0, message('vue-spa', 900, 900))]).stages).toEqual({})
  })

  test('stagesIn lists stages in chain order, unknown ones last, and tolerates old results without stages', async () => {
    const { stagesIn } = await import('../../src/lib/stages')
    expect(stagesIn([{ stages: { ready: 1, 'zz:custom': 2, bootstrap: 0 } }, { stages: { 'handshake:start': 1 } }, {}])).toEqual(['bootstrap', 'handshake:start', 'ready', 'zz:custom'])
  })
})

describe('TBT, INP and CLS', () => {
  test('medians: TBT from the metrics, INP only from runs with an interaction, CLS from the latest vitals', () => {
    const runs: RunResult[] = [
      { ...result('vue-spa', 1, message('vue-spa', 300, 200, { tbt: 100, cls: 0.05 })), vitals: { inp: 120, cls: 0.2 } },
      result('vue-spa', 2, message('vue-spa', 300, 200, { tbt: 300, cls: 0.1 })),
      { ...result('vue-spa', 3, message('vue-spa', 300, 200, { tbt: 200, cls: 0 })), vitals: { inp: null, cls: 0 } },
    ]
    const summary = summarise('vue-spa', runs)
    expect(summary.vitals).toEqual({ tbt: 200, inp: 120, cls: 0.1 })
    const [header, first] = toCsv(runs).trim().split('\n')
    const columns = header!.split(',')
    const cells = first!.split(',')
    expect([cells[columns.indexOf('tbt')], cells[columns.indexOf('inp')], cells[columns.indexOf('cls')]]).toEqual(['100', '120', '0.2'])
  })

  test('results without them (older files) have null medians', () => {
    const summary = summarise('vue-spa', [result('vue-spa', 1, message('vue-spa', 300, 200))])
    expect(summary.vitals).toEqual({ tbt: null, inp: null, cls: null })
  })
})
