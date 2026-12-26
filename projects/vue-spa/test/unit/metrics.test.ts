import { describe, expect, test } from 'vitest'
import { classifyResource, createMetricsCollector, cumulativeLayoutShift, PLAIN_MARKS, totalBlockingTime } from '../../src/contract/metrics'

describe('metrics collector', () => {
  test('classifies resources by type', () => {
    expect(classifyResource({ name: 'http://x/assets/index-abc.js', initiatorType: 'script' })).toBe('script')
    expect(classifyResource({ name: 'http://x/assets/CardForm-abc.js', initiatorType: 'link' })).toBe('script')
    expect(classifyResource({ name: 'http://x/assets/index-abc.css', initiatorType: 'link' })).toBe('css')
    expect(classifyResource({ name: 'http://x/api/pl/player', initiatorType: 'fetch' })).toBe('fetch')
    expect(classifyResource({ name: 'http://x/font.woff2', initiatorType: 'css' })).toBe('font')
  })

  test('TBT counts the part over 50 ms of each long task between FCP and Ready', () => {
    const tasks = [
      { startTime: 50, duration: 200 }, // ends at 250: 150 ms after FCP (100), so 100 ms blocking
      { startTime: 300, duration: 40 }, // under 50 ms: not blocking
      { startTime: 400, duration: 120 }, // 70 ms blocking
      { startTime: 900, duration: 300 }, // starts after Ready (800): not counted
    ]
    expect(totalBlockingTime(tasks, 100, 800)).toBe(170)
    expect(totalBlockingTime(tasks, null, 800)).toBeNull()
    expect(totalBlockingTime([], 100, 800)).toBe(0)
  })

  test('CLS is the largest session window of shifts not caused by input', () => {
    const shifts = [
      { startTime: 100, value: 0.05, hadRecentInput: false },
      { startTime: 600, value: 0.04, hadRecentInput: false }, // same window: 0.09
      { startTime: 700, value: 0.5, hadRecentInput: true }, // after input: ignored
      { startTime: 3000, value: 0.02, hadRecentInput: false }, // more than 1 s later: a new window
    ]
    expect(cumulativeLayoutShift(shifts)).toBe(0.09)
    expect(cumulativeLayoutShift([])).toBe(0)
  })

  test('the plain step names map the stages that end each serial start-up step', () => {
    expect(PLAIN_MARKS).toEqual({ 'handshake:end': 'config', 'live-data:end': 'session', 'payments:resolved': 'catalog', ready: 'ready' })
  })

  test('side-effect guard: without window it is a no-op (build time, server render)', () => {
    const collector = createMetricsCollector({ variant: 'vue-spa', page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' } })
    expect(() => collector.markReady()).not.toThrow()
    expect(collector.readyCount).toBe(0)
  })
})
