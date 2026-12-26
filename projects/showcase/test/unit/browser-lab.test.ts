import { describe, expect, test } from 'vitest'
import { browserName } from '../../src/lib/browser-lab'
import { debtMs, MAX_DEBT_MS } from '../../src/lib/cpu-slowdown'
import { frameTimes } from '../../src/lib/film'
import { paintedOnly } from '../../src/lib/snapshots'

describe('the in-browser lab', () => {
  test('the slowdown: every ms of the checkout costs (rate - 1) ms more, capped per turn', () => {
    expect(debtMs(10, 4)).toBe(30)
    expect(debtMs(10, 1)).toBe(0)
    expect(debtMs(-3, 4)).toBe(0) // the lab's own exempt work can make it negative
    expect(debtMs(1000, 6)).toBe(MAX_DEBT_MS) // a hidden tab's long gap doesn't freeze the page
  })

  test("frames are timed from the checkout's navigation start, in order, and earlier ones dropped", () => {
    const shots = [
      { at: 1300, src: 'b' },
      { at: 990, src: 'before' },
      { at: 1000.4, src: 'a' },
    ]
    expect(frameTimes(shots, 1000)).toEqual([
      { t: 0, src: 'a' },
      { t: 300, src: 'b' },
    ])
  })

  test('page copies: none before the first paint, which shows the last copy before it', () => {
    const copies = [{ at: 100 }, { at: 180 }, { at: 260 }, { at: 400 }]
    expect(paintedOnly(copies, 200)).toEqual([{ at: 200 }, { at: 260 }, { at: 400 }])
    expect(paintedOnly(copies, 260)).toEqual([{ at: 260 }, { at: 400 }])
    expect(paintedOnly(copies, 50)).toEqual(copies)
    expect(paintedOnly(copies, null)).toEqual(copies)
  })

  test("the strip's caption names the browser", () => {
    expect(browserName('Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36')).toBe('Chrome 159')
    expect(browserName('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0')).toBe('Edge 159')
    expect(browserName('Mozilla/5.0 (Macintosh) Gecko/20100101 Firefox/150.0')).toBe('Firefox 150')
    expect(browserName('Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15')).toBe('Safari 26')
    expect(browserName('curl/8')).toBe('your browser')
  })
})
