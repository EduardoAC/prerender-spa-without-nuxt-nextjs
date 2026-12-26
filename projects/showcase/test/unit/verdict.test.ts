import { describe, expect, test } from 'vitest'
import type { VariantSummary } from '../../src/lib/stats'
import { runVerdict } from '../../src/lib/verdict'

type Pair = [number | null, number | null]

/** A summary with only what the verdict reads: median / P90 per timing, and the gap. */
function summary(key: string, t: { ttfb: Pair; fcp: Pair; lcp: Pair; ready: Pair; gap: number | null }): VariantSummary {
  const timing = ([median, p90]: Pair) => ({ median, p90 })
  const none = { html: null, js: null, css: null, json: null, other: null, total: null }
  return {
    variant: key,
    runs: 20,
    failed: 0,
    timings: { ttfb: timing(t.ttfb), fcp: timing(t.fcp), lcp: timing(t.lcp), ready: timing(t.ready) },
    requests: none,
    transferKb: none,
    serverTimingMs: null,
    visibleToUsableMs: t.gap,
    stages: {},
  }
}

// The Vue rows of the committed run, results/2026-12-25T1924.md.
const vue = (suffix = '') => [
  summary(`vue-spa${suffix}`, { ttfb: [22, 26], fcp: [552, 560], lcp: [772, 796], ready: [744, 761], gap: 0 }),
  summary(`vue-ssg${suffix}`, { ttfb: [22, 23], fcp: [216, 232], lcp: [216, 232], ready: [792, 823], gap: 571 }),
  summary(`vue-ssr${suffix}`, { ttfb: [119, 161], fcp: [324, 376], lcp: [324, 376], ready: [994, 1093], gap: 672 }),
]

describe('what a run means for the customer', () => {
  test('nothing measured, or only failed runs', () => {
    expect(runVerdict([])).toBeNull()
    expect(runVerdict([{ ...vue()[0]!, failed: 20 }])).toBeNull()
  })

  test('the committed Vue run, in words', () => {
    const verdict = runVerdict(vue())!
    expect(verdict.notes).toEqual([])
    expect(verdict.frameworks.map((f) => f.framework)).toEqual(['vue'])
    expect(verdict.frameworks[0]!.sentences).toEqual([
      'Vue SSG wrapper shows the payment form first, at 216 ms; Vue SSR (Nuxt) 108 ms later and Vue SPA 556 ms later.',
      'Vue SPA lets the customer pay first, at 744 ms; Vue SSG wrapper 48 ms later and Vue SSR (Nuxt) 250 ms later.',
      'Against the Vue SPA, the Vue SSG wrapper shows the form 556 ms sooner, and Pay works 48 ms later.',
      'Against the Vue SPA, the Vue SSR (Nuxt) shows the form 448 ms sooner, and Pay works 250 ms later.',
      'On screen but not usable yet: the Vue SSG wrapper for 571 ms and the Vue SSR (Nuxt) for 672 ms.',
      'The Vue SPA shows its form only once it works, after a placeholder from 552 ms: until then the customer waits for every start-up step.',
      "The Vue SSR (Nuxt)'s first byte arrives at 119 ms, built by a server for this visit, against 22 ms for a static page from the CDN edge.",
    ])
  })

  test('a difference inside the runs’ own spread reads as about the same time', () => {
    const rows = vue()
    rows[1] = summary('vue-ssg', { ttfb: [22, 23], fcp: [216, 232], lcp: [216, 232], ready: [760, 823], gap: 544 })
    const sentences = runVerdict(rows)!.frameworks[0]!.sentences
    expect(sentences).toContain('Against the Vue SPA, the Vue SSG wrapper shows the form 556 ms sooner, and Pay works at about the same time.')
  })

  test('runs loaded alone win over raced ones, the shipped chain over a scenario, and the SPA fallback is left out', () => {
    const alone = vue()
    const raced = vue('@concurrent').map((row) => ({ ...row, timings: { ...row.timings, ready: { median: 5000, p90: 5000 } } }))
    const fallback = summary('vue-ssg+spa', { ttfb: [22, 22], fcp: [900, 900], lcp: [900, 900], ready: [900, 900], gap: 0 })
    const serial = summary('vue-spa~serial', { ttfb: [22, 22], fcp: [900, 900], lcp: [2000, 2000], ready: [2000, 2000], gap: 0 })
    const verdict = runVerdict([...raced, fallback, serial, ...alone])!
    expect(verdict.frameworks[0]!.rows.map((row) => row.key)).toEqual(['vue-spa', 'vue-ssg', 'vue-ssr'])
    expect(verdict.notes).toEqual([])
  })

  test('says when the runs were raced, ran an opt-in chain, or missed a paint', () => {
    const rows = vue('@concurrent')
    rows[0] = summary('vue-spa~serial@concurrent', { ttfb: [22, 22], fcp: [552, 560], lcp: [null, null], ready: [1744, 1761], gap: null })
    const verdict = runVerdict([...rows, summary('react-ssg@concurrent', { ttfb: [22, 23], fcp: [220, 248], lcp: [220, 248], ready: [949, 986], gap: 724 })])!
    expect(verdict.frameworks.map((f) => f.framework)).toEqual(['vue', 'react'])
    expect(verdict.notes).toHaveLength(3)
    expect(verdict.notes[0]).toMatch(/^Raced:/)
    expect(verdict.notes[1]).toBe("The SPA and SSG rows ran the serial start-up chain; the SSR checkouts don't have one to change.")
    expect(verdict.notes[2]).toBe(
      "Vue SPA reported no LCP: the browser didn't paint its frame, off screen or in a hidden tab, and some embedded browser panes never report it. In Chrome, keep the tab visible, select one framework so every frame is on screen, and run again.",
    )
    // With no LCP, the SPA is left out of the paint ranking but still compared on Pay.
    const sentences = verdict.frameworks[0]!.sentences
    expect(sentences[0]).toBe('Vue SSG wrapper shows the payment form first, at 216 ms; Vue SSR (Nuxt) 108 ms later.')
    expect(sentences).toContain('Against the Vue SPA, Pay works 952 ms sooner in the Vue SSG wrapper.')
  })
})
