import { describe, expect, test } from 'vitest'
import { describeThreshold, rate } from '../../src/lib/vitals'

describe('Web Vitals ratings', () => {
  test('good up to the first threshold, poor above the second, needs improvement between', () => {
    expect(rate('lcp', 2500)).toBe('good')
    expect(rate('lcp', 2501)).toBe('needs-improvement')
    expect(rate('lcp', 4000)).toBe('needs-improvement')
    expect(rate('lcp', 4001)).toBe('poor')
    expect(rate('ttfb', 800)).toBe('good')
    expect(rate('ttfb', 1801)).toBe('poor')
    expect(rate('fcp', 2000)).toBe('needs-improvement')
    expect(rate('inp', 200)).toBe('good')
    expect(rate('inp', 501)).toBe('poor')
    expect(rate('tbt', 300)).toBe('needs-improvement')
    expect(rate('cls', 0.1)).toBe('good')
    expect(rate('cls', 0.12)).toBe('needs-improvement')
    expect(rate('cls', 0.3)).toBe('poor')
  })

  test('no rating without a value, or for a metric without a threshold (Ready, the gap)', () => {
    expect(rate('lcp', null)).toBeNull()
    expect(rate('lcp', undefined)).toBeNull()
    expect(rate('ready', 100)).toBeNull()
    expect(rate('gap', 100)).toBeNull()
  })

  test('thresholds read with their units', () => {
    expect(describeThreshold('lcp')).toBe('good up to 2500 ms, poor above 4000 ms')
    expect(describeThreshold('cls')).toBe('good up to 0.1, poor above 0.25')
    expect(describeThreshold('ready')).toBeNull()
  })
})
