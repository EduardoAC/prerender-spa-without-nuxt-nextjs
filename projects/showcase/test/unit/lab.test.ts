import { describe, expect, test } from 'vitest'
import { allowedOrigin, parseLabRequest } from '../../scripts/lab-core.ts'
import markets from '../../src/contract/markets.json'
import { filmstrip, slotState } from '../../src/lib/lab'

const page = { market: 'pl', locale: 'pl-PL', journey: 'deposit' }

describe('the lab only does what the showcase needs', () => {
  test('a valid request keeps the page, the CPU rate and the edge session', () => {
    const request = parseLabRequest({ variant: 'vue-ssg', page, cpu: 4, session: { profile: 'custom', cache: 'cold', latency: { edge: 0, origin: 300, server: 5 }, downloadKbps: 1600 } }, markets)
    expect(request).toEqual({ variant: 'vue-ssg', page, startup: 'default', cpu: 4, session: { profile: 'custom', cache: 'cold', latency: { edge: 0, origin: 300, server: 5 }, downloadKbps: 1600 } })
    expect(parseLabRequest({ variant: 'react-ssr', page }, markets)).toMatchObject({ cpu: 1, session: { profile: 'none', cache: 'cold' } })
  })

  test('nothing outside the known variants, pages and CPU rates', () => {
    expect(() => parseLabRequest({ variant: 'https://example.com', page }, markets)).toThrow(/variant must be one of/)
    expect(() => parseLabRequest({ variant: 'vue-spa', page, startup: '&x=1' }, markets)).toThrow(/startup must be one of/)
    expect(parseLabRequest({ variant: 'vue-spa', page, startup: 'serial' }, markets).startup).toBe('serial')
    expect(() => parseLabRequest({ variant: 'vue-spa', page: { ...page, market: 'xx' } }, markets)).toThrow(/unknown market/)
    expect(() => parseLabRequest({ variant: 'vue-spa', page: { ...page, locale: 'ro-RO' } }, markets)).toThrow(/unknown locale/)
    expect(() => parseLabRequest({ variant: 'vue-spa', page: { ...page, journey: 'refund' } }, markets)).toThrow(/unknown journey/)
    expect(() => parseLabRequest({ variant: 'vue-spa', page, cpu: 100 }, markets)).toThrow(/cpu must be one of/)
  })

  test('only pages on this machine may drive it', () => {
    for (const origin of ['http://localhost:8080', 'https://localhost', 'http://127.0.0.1:5173']) expect(allowedOrigin(origin)).toBe(true)
    for (const origin of ['https://example.com', 'http://localhost.example.com', 'https://checkout.prerender-pay.pl', undefined]) expect(allowedOrigin(origin)).toBe(false)
  })
})

describe('the filmstrip', () => {
  const frames = [
    { t: 0, src: 'blank' },
    { t: 640, src: 'form' },
    { t: 300, src: 'skeleton' },
  ]

  test('each slot shows the last frame painted by then, one slot per step until the end', () => {
    expect(filmstrip(frames, 250, 1000).map((slot) => [slot.t, slot.frame?.src])).toEqual([
      [0, 'blank'],
      [250, 'blank'],
      [500, 'skeleton'],
      [750, 'form'],
      [1000, 'form'],
    ])
    // Painted at 120 ms: not on screen yet at 100 ms.
    expect(filmstrip([{ t: 120, src: 'late' }], 100, 200).map((slot) => slot.frame?.src ?? null)).toEqual([null, null, 'late'])
  })

  test('a slot is loading, visible from LCP, usable from Ready', () => {
    const metrics = { lcp: 700, ready: 1900 } as Parameters<typeof slotState>[1]
    expect([0, 699, 700, 1899, 1900].map((t) => slotState(t, metrics))).toEqual(['loading', 'loading', 'visible', 'visible', 'usable'])
    expect(slotState(5000, null)).toBe('loading')
  })
})
