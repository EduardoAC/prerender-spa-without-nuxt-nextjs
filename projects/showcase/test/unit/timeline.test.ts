import { describe, expect, test } from 'vitest'
import { buildTimeline, lineAt, TIMELINE_COLUMNS } from '../../src/lib/timeline'

describe('timeline geometry', () => {
  test('grid lines run from 1 at 0 ms to 201 at the end of the scale, clamped', () => {
    expect(lineAt(0, 1000)).toBe(1)
    expect(lineAt(500, 1000)).toBe(101)
    expect(lineAt(1000, 1000)).toBe(TIMELINE_COLUMNS + 1)
    expect(lineAt(5000, 1000)).toBe(TIMELINE_COLUMNS + 1)
    expect(lineAt(-5, 1000)).toBe(1)
    expect(lineAt(10, 0)).toBe(1)
  })

  test('the serial steps become segments, in order, ending at Ready', () => {
    const { segments } = buildTimeline({ ttfb: 100, lcp: 400, ready: 1000, stages: { 'handshake:end': 300, 'live-data:end': 600, 'payments:resolved': 700, ready: 1000 } }, 1000)
    expect(segments.map((s) => [s.key, s.from, s.to])).toEqual([
      ['ttfb', 0, 100],
      ['config', 100, 300],
      ['session', 300, 600],
      ['catalog', 600, 700],
      ['ready', 700, 1000],
    ])
    expect(segments.map((s) => [s.start, s.end])).toEqual([[1, 21], [21, 61], [61, 121], [121, 141], [141, 201]])
  })

  test('a server-rendered load has only the steps it marks, and a tiny step keeps one column', () => {
    const { segments } = buildTimeline({ ttfb: 300, lcp: 320, ready: 301, stages: { 'handshake:end': 300.5 } }, 1000)
    expect(segments.map((s) => s.key)).toEqual(['ttfb', 'config', 'ready'])
    for (const s of segments) expect(s.end).toBeGreaterThan(s.start)
  })

  test('markers for TTFB, LCP and Ready, and the LCP → Ready gap', () => {
    const { markers, gap } = buildTimeline({ ttfb: 100, lcp: 400, ready: 1000 }, 2000)
    expect(markers).toEqual([
      { key: 'ttfb', at: 100, line: 11 },
      { key: 'lcp', at: 400, line: 41 },
      { key: 'ready', at: 1000, line: 101 },
    ])
    expect(gap).toEqual({ ms: 600, start: 41, end: 101 })
  })

  test('nothing to draw before Ready; no gap without LCP; a marker at the end stays inside the grid', () => {
    expect(buildTimeline({ ttfb: 10, lcp: 20, ready: null }, 1000)).toEqual({ segments: [], markers: [], gap: null })
    const { gap, markers } = buildTimeline({ ttfb: 10, lcp: null, ready: 1000 }, 1000)
    expect(gap).toBeNull()
    expect(markers.at(-1)).toEqual({ key: 'ready', at: 1000, line: TIMELINE_COLUMNS })
  })
})
