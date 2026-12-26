// The Web Vitals thresholds, to colour each number good, needs improvement or
// poor. TTFB, FCP, LCP, INP and CLS are web.dev's; TBT is Lighthouse's (a lab
// metric). Ready is this demo's own mark and has no threshold.
export type Rating = 'good' | 'needs-improvement' | 'poor'

export const THRESHOLDS = {
  ttfb: [800, 1800],
  fcp: [1800, 3000],
  lcp: [2500, 4000],
  tbt: [200, 600],
  inp: [200, 500],
  cls: [0.1, 0.25],
} as const satisfies Record<string, readonly [number, number]>

export type RatedMetric = keyof typeof THRESHOLDS

/** Good up to the first threshold, poor above the second. null when there's no value or no threshold. */
export function rate(metric: string, value: number | null | undefined): Rating | null {
  if (typeof value !== 'number' || !(metric in THRESHOLDS)) return null
  const [good, poor] = THRESHOLDS[metric as RatedMetric]
  return value <= good ? 'good' : value <= poor ? 'needs-improvement' : 'poor'
}

export const RATING_LABEL: Record<Rating, string> = { good: 'Good', 'needs-improvement': 'Needs improvement', poor: 'Poor' }

/** What a threshold reads like, for a tooltip: "good up to 2500 ms, poor above 4000 ms". */
export function describeThreshold(metric: string): string | null {
  if (!(metric in THRESHOLDS)) return null
  const [good, poor] = THRESHOLDS[metric as RatedMetric]
  const unit = metric === 'cls' ? '' : ' ms'
  return `good up to ${good}${unit}, poor above ${poor}${unit}`
}
