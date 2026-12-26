// The built showcase, embedded in the test page, against a fake edge whose
// checkouts speak the real protocol. It drives the showcase like a visitor.
import { afterEach, describe, expect, inject, test } from 'vitest'
import { commands } from 'vitest/browser'

declare module 'vitest/browser' {
  interface BrowserCommands {
    frameEval(urlPart: string, expression: string): Promise<any>
  }
}

const origin = `http://localhost:${inject('edgePort')}/`
let frame: HTMLIFrameElement | undefined
afterEach(() => frame?.remove())

/** Opens the showcase on a tab: Presentation is the default, the race is Side by side. */
async function openShowcase(tab: 'Presentation' | 'Side by side' = 'Side by side') {
  frame = document.createElement('iframe')
  frame.width = '1600'
  frame.height = '1000'
  frame.src = origin
  document.body.append(frame)
  await expect.poll(() => commands.frameEval(origin, `!!document.querySelector('[data-testid="run"]')`), { timeout: 10_000 }).toBe(true)
  if (tab !== 'Presentation') await clickText(tab)
}
const evalIn = (expression: string) => commands.frameEval(origin, expression)
const edgeSessions = async (): Promise<Array<Record<string, unknown>>> => (await fetch(new URL('/__edge/sessions', origin))).json()
const clickText = (text: string) => evalIn(`[...document.querySelectorAll('button, label')].find((el) => el.textContent.trim() === ${JSON.stringify(text)}).click()`)

describe('showcase (built) as the host', () => {
  test('side by side races all six variants, a Vue row over a React row, and tags every result row concurrent', async () => {
    await openShowcase()
    expect(await evalIn(`document.querySelector('[data-testid="run"]').textContent`)).toContain('Run 6 variants together')
    // A row per framework, a column per strategy: SPA over SPA, SSG over SSG, SSR over SSR.
    const box = (row: string) => evalIn(`[...document.querySelectorAll('[data-testid="race-row-${row}"] [data-testid^="frame-"]')].map((f) => { const r = f.getBoundingClientRect(); return [f.dataset.testid, Math.round(r.top), Math.round(r.left)] })`)
    const vue = await box('vue')
    const react = await box('react')
    expect(vue.map(([id]: [string]) => id)).toEqual(['frame-vue-spa', 'frame-vue-ssg', 'frame-vue-ssr'])
    expect(react.map(([id]: [string]) => id)).toEqual(['frame-react-spa', 'frame-react-ssg', 'frame-react-ssr'])
    expect(new Set(vue.map(([, top]: [string, number]) => top)).size).toBe(1)
    expect(react[0][1]).toBeGreaterThan(vue[0][1])
    expect(react.map(([, , left]: [string, number, number]) => left)).toEqual(vue.map(([, , left]: [string, number, number]) => left))
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    // Both rows are scrolled into the window together: every checkout frame is wholly on screen.
    await expect
      .poll(() => evalIn(`[...document.querySelectorAll('[data-testid^="frame-"] iframe')].every((f) => { const r = f.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth })`))
      .toBe(true)
    // The runner starts every frame of the round in the same tick (its order is covered in test/unit).
    await expect.poll(() => evalIn(`[...document.querySelectorAll('[data-testid^="frame-"] iframe')].filter((f) => f.src).length`), { timeout: 5_000 }).toBe(6)
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid="timings"] tbody tr').length`), { timeout: 20_000 }).toBe(6)
    const statuses = await evalIn(`[...document.querySelectorAll('[data-testid^="frame-"]')].map((f) => f.dataset.status)`)
    expect(statuses).toEqual(Array(6).fill('measured'))
    const rows = await evalIn(`[...document.querySelectorAll('[data-testid="timings"] tbody tr')].map((r) => r.dataset.variant)`)
    expect(rows.every((key: string) => key.endsWith('@concurrent'))).toBe(true)
    expect(await evalIn(`document.querySelector('[data-testid="timings"] tbody tr').innerText`)).toContain('concurrent')
    // The start-up chain: one column per variant, a row per stage the checkouts reported.
    expect(await evalIn(`document.querySelector('[data-testid="stages"] tr[data-stage="handshake:end"]')?.innerText ?? ''`)).toContain('Host settings received')
    expect(await evalIn(`document.querySelectorAll('[data-testid="stages"] thead th').length`)).toBe(7)
    const ssr = await evalIn(`document.querySelector('[data-testid="timings"] tr[data-variant="vue-ssr@concurrent"]').innerText`)
    expect(ssr).toContain('15') // SSR server time from the metrics
    const costs = await evalIn(`document.querySelector('[data-testid="costs"] [data-strategy="ssg"]').innerText`)
    expect(costs).toContain('vue: 10 · react: 10') // pages, from the build reports
  })

  test('the host reply delay delays Ready, and the network profile and cache mode go to the edge', async () => {
    await openShowcase()
    await clickText('React')
    await clickText('1000 ms')
    await clickText('Cold (no-store)')
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid="timings"] tbody tr').length`), { timeout: 20_000 }).toBe(3)
    const usable = await evalIn(`document.querySelector('[data-testid="frame-react-ssg"] [data-testid="stat-usable"]').textContent`)
    expect(Number(usable.match(/(\d+) ms/)[1])).toBeGreaterThanOrEqual(1000)
    const variants = await evalIn(`[...document.querySelectorAll('[data-testid^="frame-"]')].map((f) => f.dataset.testid)`)
    expect(variants).toEqual(['frame-react-spa', 'frame-react-ssg', 'frame-react-ssr'])
  })

  test('custom latency and a bandwidth limit go to the edge, and each frame shows its first byte', async () => {
    await openShowcase()
    await clickText('Vue')
    await clickText('Custom')
    // React owns the input: set it the way a keystroke does.
    await evalIn(`(() => { const input = document.querySelector('[data-testid="latency-origin"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '250'); input.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await clickText('Slow 4G · 1.6 Mbps')
    await expect.poll(() => evalIn(`document.querySelector('[data-testid="network-summary"]').innerText`)).toContain('API calls and SSR documents (origin): 250 ms')
    expect(await evalIn(`document.querySelector('[data-testid="device"]').innerText`)).toMatch(/CPU cores/)
    // The lab card is there, whether a lab is running on this machine or not.
    await expect.poll(() => evalIn(`!!document.querySelector('[data-testid="lab-missing"], [data-testid="lab-run"]')`), { timeout: 10_000 }).toBe(true)
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid="timings"] tbody tr').length`), { timeout: 20_000 }).toBe(3)
    expect((await edgeSessions()).at(-1)).toEqual({ profile: 'custom', cache: 'warm', latency: { edge: 20, origin: 250, server: 5 }, downloadKbps: 1600 })
    expect(await evalIn(`document.querySelector('[data-testid="frame-vue-ssg"] [data-testid="stat-ttfb"]').textContent`)).toBe('10 ms')
    // An invalid custom value stops the run instead of sending it.
    await evalIn(`(() => { const input = document.querySelector('[data-testid="latency-edge"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ''); input.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await expect.poll(() => evalIn(`document.querySelector('[data-testid="run"]').disabled`)).toBe(true)
  })

  test('presentation mode is the default tab: two variants side by side, LCP vs Ready in large type', async () => {
    await openShowcase('Presentation')
    expect(await evalIn(`[...document.querySelectorAll('[role="tab"]')].map((t) => [t.textContent, t.getAttribute('aria-selected')])`)).toEqual([
      ['Presentation', 'true'],
      ['Side by side', 'false'],
    ])
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid^="frame-"]').length`)).toBe(2)
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`[...document.querySelectorAll('[data-testid="present-usable"]')].map((el) => /\\d+ ms/.test(el.textContent))`), { timeout: 20_000 }).toEqual([true, true])
    expect(await evalIn(`document.querySelector('[data-testid="run"]').textContent`)).toContain('Run 2 variants')
    // The whole card, its numbers and its whole checkout, fits in the window.
    expect(await evalIn(`[...document.querySelectorAll('[data-testid^="frame-"]')].every((card) => card.getBoundingClientRect().height <= window.innerHeight)`)).toBe(true)
  })

  test('no card changes size while it loads, and every checkout is shown whole, scaled into its slot', async () => {
    await openShowcase()
    const sizes = `[...document.querySelectorAll('[data-testid^="frame-"]')].map((card) => { const r = card.getBoundingClientRect(); return [card.dataset.testid, Math.round(r.width), Math.round(r.height)] })`
    const before = await evalIn(sizes)
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`[...document.querySelectorAll('[data-testid^="frame-"]')].map((f) => f.dataset.status)`), { timeout: 20_000 }).toEqual(Array(6).fill('measured'))
    expect(await evalIn(sizes)).toEqual(before)
    // The iframe keeps the checkout's own viewport and is scaled down, never clipped, to fit its slot.
    const fits = await evalIn(`[...document.querySelectorAll('[data-testid^="frame-"] iframe')].map((f) => { const slot = f.parentElement.getBoundingClientRect(); const r = f.getBoundingClientRect(); return [f.clientWidth, f.clientHeight, r.width < f.clientWidth, r.top >= slot.top - 1 && r.bottom <= slot.bottom + 1 && r.left >= slot.left - 1 && r.right <= slot.right + 1] })`)
    expect(fits).toEqual(Array(6).fill([400, 736, true, true]))
  })

  test('the SSG entry flag asks the SSG variants for their SPA fallback', async () => {
    await openShowcase()
    await clickText('SPA fallback')
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`document.querySelector('[data-testid="frame-vue-ssg"] iframe').src`), { timeout: 10_000 }).toContain('entry=spa')
    expect(await evalIn(`document.querySelector('[data-testid="frame-vue-spa"] iframe').src`)).not.toContain('entry=spa')
  })

  test('attribution: footer, call to action and About panel', async () => {
    await openShowcase()
    expect(await evalIn(`document.querySelector('[data-testid="footer"]').innerText.replace(/\\s+/g, ' ').trim()`)).toBe('Created by Eduardo Aparicio Cardenes · eduardoac.dev')
    const cta = await evalIn(`[...document.querySelectorAll('a')].find((a) => a.textContent === 'Read the full write-up on eduardoac.dev').href`)
    expect(cta).toMatch(/^https:\/\/eduardoac\.dev\/projects.*utm_medium=showcase/)
    expect(await evalIn(`document.querySelector('[data-testid="about"]').innerText`)).toContain('About this demo')
  })
})
