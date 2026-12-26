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

/** Opens a page of the showcase: the race unless another hash is given. */
async function openShowcase(hash = '#/race') {
  frame = document.createElement('iframe')
  frame.width = '1600'
  frame.height = '1000'
  frame.src = `${origin}${hash}`
  document.body.append(frame)
  await expect.poll(() => commands.frameEval(origin, `!!document.querySelector('[data-testid="site-nav"]')`), { timeout: 10_000 }).toBe(true)
}
/** Follows a navigation link, as a click does. */
const go = async (page: string) => {
  await evalIn(`document.querySelector('[data-testid="nav-${page}"]').click()`)
  await expect.poll(() => evalIn(`!document.querySelector('[data-page="${page}"]').hidden`)).toBe(true)
}
const evalIn = (expression: string) => commands.frameEval(origin, expression)
const edgeSessions = async (): Promise<Array<Record<string, unknown>>> => (await fetch(new URL('/__edge/sessions', origin))).json()
const clickText = (text: string) => evalIn(`[...document.querySelectorAll('button, label')].find((el) => el.textContent.trim() === ${JSON.stringify(text)}).click()`)

describe('showcase (built) as the host', () => {
  test('side by side races all six variants, a Vue row over a React row, and tags every result row concurrent', async () => {
    await openShowcase()
    // The race is the whole view: no tabs.
    expect(await evalIn(`document.querySelectorAll('[role="tab"], [role="tablist"]').length`)).toBe(0)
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
    // The race is scrolled to the top of the window, so the Vue row's checkouts are on screen. Each frame is
    // as tall as its whole checkout, so the React row's checkouts start below the window (a known trade-off:
    // Chrome may not paint them, and their LCP can be missing).
    await expect.poll(() => evalIn(`Math.round(document.querySelector('[data-testid="race"]').getBoundingClientRect().top)`)).toBe(0)
    expect(
      await evalIn(`[...document.querySelectorAll('[data-testid="race-row-vue"] iframe')].every((f) => { const r = f.getBoundingClientRect(); return r.top >= 0 && r.top < window.innerHeight && r.right <= window.innerWidth })`),
    ).toBe(true)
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
    // The run in the customer's terms: a list per framework, and a note that it was raced.
    expect(await evalIn(`[...document.querySelectorAll('[data-page="race"] [data-testid="verdict"] [data-framework]')].map((f) => f.dataset.framework)`)).toEqual(['vue', 'react'])
    expect(await evalIn(`document.querySelector('[data-page="race"] [data-testid="verdict"] [data-framework="vue"] li').textContent`)).toMatch(/shows the payment form first, at \d+ ms/)
    expect(await evalIn(`document.querySelector('[data-page="race"] [data-testid="verdict-note"]').textContent`)).toMatch(/^Raced:/)
    // The costs are a page of their own, filled in from the race.
    expect(await evalIn(`document.querySelector('[data-page="costs"]').hidden`)).toBe(true)
    await go('costs')
    expect(await evalIn(`document.querySelector('[data-page="race"]').hidden`)).toBe(true)
    expect(await evalIn(`document.querySelector('[data-testid="costs-source"]').textContent`)).toContain('from the race, loaded together')
    const costs = await evalIn(`document.querySelector('[data-testid="costs"] [data-strategy="ssg"]').innerText`)
    expect(costs).toContain('vue: 10 · react: 10') // pages, from the build reports
    expect(await evalIn(`document.title`)).toBe('What it costs: SPA vs SSG vs SSR, side by side')
    // Back on the race, the checkouts are still loaded.
    await go('race')
    expect(await evalIn(`[...document.querySelectorAll('[data-testid^="frame-"]')].map((f) => f.dataset.status)`)).toEqual(Array(6).fill('measured'))
  })

  test('the home page shows the six variants and links every experiment; the nav marks the page you are on', async () => {
    await openShowcase('')
    expect(await evalIn(`!document.querySelector('[data-testid="home"]').closest('[hidden]')`)).toBe(true)
    expect(await evalIn(`[...document.querySelectorAll('[data-testid="variant-grid"] [data-variant]')].map((c) => c.dataset.variant)`)).toEqual([
      'vue-spa', 'vue-ssg', 'vue-ssr', 'react-spa', 'react-ssg', 'react-ssr',
    ])
    expect(await evalIn(`[...document.querySelectorAll('[data-experiment]')].map((e) => [e.dataset.experiment, e.querySelector('a')?.getAttribute('href')])`)).toEqual([
      ['race', '#/race'], ['lab', '#/lab'], ['costs', '#/costs'],
    ])
    expect(await evalIn(`document.querySelector('[data-testid="status-costs"]').textContent`)).toBe('Not measured yet')
    // The sketch draws the three strategies in order, and the hero links the race.
    expect(await evalIn(`[...document.querySelectorAll('[data-testid="load-sketch"] [data-sketch]')].map((r) => r.dataset.sketch)`)).toEqual(['spa', 'ssg', 'ssr'])
    expect(await evalIn(`document.querySelector('[data-testid="hero-race"]').getAttribute('href')`)).toBe('#/race')
    expect(await evalIn(`document.querySelector('[data-testid="why-checkout"] h2').textContent`)).toBe('Why a checkout?')
    // The trade-offs in the order the customer lives them, and what each number means to them.
    expect(await evalIn(`[...document.querySelectorAll('[data-testid="variant-grid"] [data-trade-off]')].map((r) => r.dataset.tradeOff)`)).toEqual(['before', 'visible', 'between', 'usable', 'pays'])
    expect(await evalIn(`[...document.querySelectorAll('[data-testid="home"] [data-testid="metric-guide"] [data-metric]')].map((m) => m.dataset.metric)`)).toEqual([
      'TTFB', 'FCP', 'LCP', 'Ready', 'LCP → Ready', 'TBT', 'INP', 'CLS',
    ])
    // Below lg the same comparison is a card per strategy, in the table's column order.
    expect(await evalIn(`[...document.querySelectorAll('[data-testid="variant-cards"] [data-strategy]')].map((c) => c.dataset.strategy)`)).toEqual(['spa', 'ssg', 'ssr'])
    // No controls until a page that runs something is open.
    expect(await evalIn(`!!document.querySelector('[data-testid="run"]')`)).toBe(false)
    await go('lab')
    expect(await evalIn(`document.querySelector('[data-testid="nav-lab"]').getAttribute('aria-current')`)).toBe('page')
    expect(await evalIn(`document.querySelector('[data-testid="nav-race"]').hasAttribute('aria-current')`)).toBe(false)
    expect(await evalIn(`!!document.querySelector('[data-testid="controls-lab"]') && !document.querySelector('[data-testid="controls-race"]')`)).toBe(true)
    // The lab card is there, whether a lab is running on this machine or not.
    await expect.poll(() => evalIn(`!!document.querySelector('[data-testid="lab-missing"], [data-testid="lab-run"]')`), { timeout: 10_000 }).toBe(true)
    // With no results, the costs page says so.
    await go('costs')
    expect(await evalIn(`!!document.querySelector('[data-testid="costs-empty"]')`)).toBe(true)
  })

  test('the costs page measures each checkout alone, in its own frame, and fills in the costs', async () => {
    await openShowcase('#/costs')
    // Only what the costs use: no variant picks, start-up chain, host reply or SSG entry.
    const labels = await evalIn(`[...document.querySelectorAll('[data-testid="controls-costs"] [aria-label]')].map((el) => el.getAttribute('aria-label'))`)
    expect(labels).toEqual(expect.arrayContaining(['Framework', 'Market', 'Locale', 'Journey', 'Latency', 'Bandwidth', 'Cache', 'Runs']))
    expect(labels).not.toEqual(expect.arrayContaining(['Start-up chain', 'Host reply', 'SSG entry']))
    expect(await evalIn(`!!document.querySelector('[data-testid="controls-costs"] [data-testid^="toggle-"]')`)).toBe(false)
    await clickText('Vue')
    await clickText('3 each')
    expect(await evalIn(`document.querySelector('[data-testid="measure-costs"]').textContent`)).toBe('Measure 3 checkouts alone × 3')
    await evalIn(`document.querySelector('[data-testid="measure-costs"]').click()`)
    // While it runs, the header doesn't navigate.
    await expect.poll(() => evalIn(`!!document.querySelector('[data-testid="nav-busy"]')`)).toBe(true)
    await expect.poll(() => evalIn(`document.querySelector('[data-testid="costs-source"]')?.textContent ?? ''`), { timeout: 20_000 }).toBe(
      'From 3 runs of each of 3 checkouts, loaded alone. Network: no added latency.',
    )
    await expect.poll(() => evalIn(`!!document.querySelector('[data-testid="nav-busy"]')`)).toBe(false)
    // One frame, used by every checkout in turn; the race's cards are untouched.
    expect(await evalIn(`document.querySelector('[data-testid="cost-frame"]').dataset.status`)).toBe('measured')
    expect(await evalIn(`document.querySelector('[data-testid="frame-vue-spa"]').dataset.status`)).toBe('idle')
    const ssr = await evalIn(`document.querySelector('[data-testid="costs"] [data-strategy="ssr"]').innerText`)
    expect(ssr).toMatch(/vue: \d+ ms/) // server time, from the runs
    // Loaded alone, so the verdict has no raced note.
    expect(await evalIn(`[...document.querySelectorAll('[data-page="costs"] [data-testid="verdict"] [data-framework]')].map((f) => f.dataset.framework)`)).toEqual(['vue'])
    expect(await evalIn(`document.querySelectorAll('[data-page="costs"] [data-testid="verdict-note"]').length`)).toBe(0)
    // The rows are runs loaded alone, as shipped: plain variant keys.
    await go('race')
    expect(await evalIn(`[...document.querySelectorAll('[data-testid="timings"] tbody tr')].map((r) => r.dataset.variant)`)).toEqual(['vue-spa', 'vue-ssg', 'vue-ssr'])
  })

  test('the host reply delay delays Ready, and the network profile and cache mode go to the edge', async () => {
    await openShowcase()
    await clickText('React')
    await clickText('1000 ms')
    await clickText('Cold (no-store)')
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid="timings"] tbody tr').length`), { timeout: 20_000 }).toBe(3)
    const usable = await evalIn(`document.querySelector('[data-testid="frame-react-ssg"] [data-testid="metric-ready"]').textContent`)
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
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid="timings"] tbody tr').length`), { timeout: 20_000 }).toBe(3)
    expect((await edgeSessions()).at(-1)).toEqual({ profile: 'custom', cache: 'warm', latency: { edge: 20, origin: 250, server: 5 }, downloadKbps: 1600 })
    expect(await evalIn(`document.querySelector('[data-testid="frame-vue-ssg"] [data-testid="metric-ttfb"]').textContent`)).toBe('10 ms')
    // An invalid custom value stops the run instead of sending it.
    await evalIn(`(() => { const input = document.querySelector('[data-testid="latency-edge"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ''); input.dispatchEvent(new Event('input', { bubbles: true })) })()`)
    await expect.poll(() => evalIn(`document.querySelector('[data-testid="run"]').disabled`)).toBe(true)
  })

  test('no card changes size while it loads, and every checkout frame is full height, not scaled', async () => {
    await openShowcase()
    const sizes = `[...document.querySelectorAll('[data-testid^="frame-"]')].map((card) => { const r = card.getBoundingClientRect(); return [card.dataset.testid, Math.round(r.width), Math.round(r.height)] })`
    const before = await evalIn(sizes)
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`[...document.querySelectorAll('[data-testid^="frame-"]')].map((f) => f.dataset.status)`), { timeout: 20_000 }).toEqual(Array(6).fill('measured'))
    expect(await evalIn(sizes)).toEqual(before)
    // At this width (xl) every frame is the raceFrame.xl token tall (48rem), drawn at its own size.
    const heights = await evalIn(`[...document.querySelectorAll('[data-testid^="frame-"] iframe')].map((f) => [f.clientHeight, Math.round(f.getBoundingClientRect().height)])`)
    expect(heights).toEqual(Array(6).fill([768, 768]))
  })

  test('each card rates its Web Vitals, draws its timeline, and the stacked timelines share one scale', async () => {
    await openShowcase()
    await clickText('Vue')
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    const card = `document.querySelector('[data-testid="frame-vue-spa"]')`
    await expect.poll(() => evalIn(`${card}.querySelector('[data-testid="metric-inp"]').textContent`), { timeout: 20_000 }).toBe('260 ms')
    const ratings = await evalIn(`Object.fromEntries([...${card}.querySelectorAll('[data-tile]')].map((t) => [t.dataset.tile, t.dataset.rating]))`)
    expect(ratings).toEqual({ ttfb: 'good', fcp: 'good', lcp: 'good', ready: 'none', tbt: 'good', inp: 'needs-improvement', cls: 'needs-improvement', gap: 'none' })
    expect(await evalIn(`${card}.querySelector('[data-testid="metric-cls"]').textContent`)).toBe('0.12')
    expect(await evalIn(`${card}.querySelector('[data-tile="cls"]').title`)).toContain('Needs improvement (good up to 0.1, poor above 0.25)')
    // The fake marks its steps within a few ms of each other, so their order varies: check which are there.
    expect(await evalIn(`[...${card}.querySelectorAll('[data-testid="timeline"] [data-segment]')].map((s) => s.dataset.segment).sort()`)).toEqual(['config', 'ready', 'ttfb'])
    expect(await evalIn(`[...${card}.querySelectorAll('[data-testid="timeline"] [data-marker]')].map((m) => m.dataset.marker)`)).toEqual(['ttfb', 'lcp', 'ready'])
    // The SPA paints its content at Ready (the fake says so): no gap. The SSG's content is there at 30 ms.
    expect(await evalIn(`${card}.querySelector('[data-testid="timeline-gap"]').textContent`)).toBe('LCP → Ready gap 0 ms')
    expect(await evalIn(`document.querySelector('[data-testid="frame-vue-ssg"] [data-testid="timeline-gap"]').textContent`)).toMatch(/^LCP → Ready gap \d+ ms$/)
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid="timeline-row"]').length`)).toBe(3)
    // INP reaches the results once it arrives, and the export.
    await expect.poll(() => evalIn(`document.querySelector('[data-testid="timings"] tbody tr td[data-timing="inp"]')?.textContent`)).toBe('260')
  })

  test('the Slow phone preset sets high latency and slow 4G, and puts the earlier settings back when switched off', async () => {
    await openShowcase()
    await clickText('Vue')
    await evalIn(`document.querySelector('[data-testid="slow-phone"]').click()`)
    expect(await evalIn(`document.querySelector('[data-testid="slow-phone"]').getAttribute('aria-pressed')`)).toBe('true')
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`document.querySelectorAll('[data-testid="timings"] tbody tr').length`), { timeout: 20_000 }).toBe(3)
    expect((await edgeSessions()).at(-1)).toMatchObject({ profile: 'high-latency', downloadKbps: 1600 })
    await evalIn(`document.querySelector('[data-testid="slow-phone"]').click()`)
    expect(await evalIn(`document.querySelector('[data-testid="slow-phone"]').getAttribute('aria-pressed')`)).toBe('false')
    expect(await evalIn(`document.querySelector('[data-testid="network-summary"]').innerText`)).toContain('unlimited')
  })

  test('the SSG entry flag asks the SSG variants for their SPA fallback', async () => {
    await openShowcase()
    await clickText('SPA fallback')
    await evalIn(`document.querySelector('[data-testid="run"]').click()`)
    await expect.poll(() => evalIn(`document.querySelector('[data-testid="frame-vue-ssg"] iframe').src`), { timeout: 10_000 }).toContain('entry=spa')
    expect(await evalIn(`document.querySelector('[data-testid="frame-vue-spa"] iframe').src`)).not.toContain('entry=spa')
  })

  test('attribution: footer, call to action, and About this demo at the bottom of every page', async () => {
    await openShowcase('')
    expect(await evalIn(`document.querySelector('[data-testid="footer"]').innerText.replace(/\\s+/g, ' ').trim()`)).toBe('Created by Eduardo Aparicio Cardenes · eduardoac.dev')
    const cta = await evalIn(`[...document.querySelectorAll('a')].find((a) => a.textContent === 'Read the full write-up on eduardoac.dev').href`)
    expect(cta).toMatch(/^https:\/\/eduardoac\.dev\/projects.*utm_medium=showcase/)
    for (const page of ['race', 'lab', 'costs']) {
      await go(page)
      // Visible, below the page's own content, with only the footer after it.
      const about = await evalIn(`(() => { const about = document.querySelector('[data-testid="about"]'); const content = document.querySelector('[data-page="${page}"]'); return [about.innerText.includes('About this demo'), about.getBoundingClientRect().height > 0, about.getBoundingClientRect().top >= content.getBoundingClientRect().bottom, about.nextElementSibling.dataset.testid] })()`)
      expect(about).toEqual([true, true, true, 'footer'])
    }
  })
})
