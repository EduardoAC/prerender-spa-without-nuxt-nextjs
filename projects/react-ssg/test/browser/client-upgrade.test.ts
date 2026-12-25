import { afterEach, describe, expect, inject, test } from 'vitest'
import { commands } from 'vitest/browser'
import { embed, type HostRun, requestLog } from './host'

declare module 'vitest/browser' {
  interface BrowserCommands {
    frameEval(urlPart: string, expression: string): Promise<any>
  }
}

const port = inject('previewPort')
const version = inject('version')
let runs = 0
/** Each embed gets a unique `run`, so commands can find its frame. */
function page(market: string, journey: string, query: string) {
  const run = `ssg-${Date.now()}-${runs++}`
  return { run, url: `http://${market}.localhost:${port}/react-ssg/v${version}/${journey}?${query}&run=${run}` }
}

let host: HostRun | undefined
afterEach(() => host?.close())

describe('react-ssg in the browser (built output, through the edge function)', () => {
  test('the prerendered form is on screen while the upgrade waits, then the live render replaces it', async () => {
    const { run, url } = page('pl', 'deposit', 'locale=pl-PL')
    host = embed(url, { channel: 'web', theme: 'light' }, 1500)
    await expect.poll(() => commands.frameEval(run, `!!document.querySelector('#root[data-server-rendered] [data-testid="form-instant-transfer"]')`), { timeout: 5000 }).toBe(true)
    await commands.frameEval(run, `window.__prerendered = document.querySelector('[data-testid="checkout"]')`)
    const message = await host.metrics
    expect(message.entry).toBe('ssg')
    // No hydration: createRoot's first commit cleared the container and rendered it again.
    expect(await commands.frameEval(run, `window.__prerendered.isConnected`)).toBe(false)
    expect(await commands.frameEval(run, `!!document.querySelector('[data-testid="checkout"]')`)).toBe(true)
    expect(await commands.frameEval(run, `document.querySelector('[data-testid="player-card"]').dataset.state`)).toBe('live')
    // Visible long before usable: LCP is the prerendered form, Ready waits for the host.
    expect(message.metrics.lcp).toBeLessThan(message.metrics.ready - 1000)
  })

  test('until Ready the prerendered form is inert: a click or a submit does nothing, and nothing moves when it comes alive', async () => {
    const { run, url } = page('pl', 'deposit', 'locale=pl-PL')
    host = embed(url, { channel: 'web', theme: 'light' }, 1500)
    await expect.poll(() => commands.frameEval(run, `!!document.querySelector('#root[data-server-rendered] [data-testid="submit"]')`), { timeout: 5000 }).toBe(true)
    const state = `(() => {
      const fieldset = document.querySelector('[data-testid="checkout-fieldset"]')
      const amount = document.querySelector('[data-testid="form-instant-transfer"] input')
      const submit = document.querySelector('[data-testid="submit"]')
      const box = document.querySelector('[data-testid="checkout"]').getBoundingClientRect()
      return { disabled: fieldset.disabled, busy: fieldset.getAttribute('aria-busy'), amount: amount.matches(':disabled'), submit: submit.matches(':disabled'), left: box.left, top: box.top, width: box.width }
    })()`
    const before = await commands.frameEval(run, state)
    expect(before).toMatchObject({ disabled: true, busy: 'true', amount: true, submit: true })
    // Before Ready, the early submit used to send a plain GET that dropped the page's settings. Now it can't start.
    const href = await commands.frameEval(run, 'location.href')
    await commands.frameEval(run, `document.querySelector('[data-testid="form-instant-transfer"] input').focus(); document.querySelector('[data-testid="submit"]').click()`)
    expect(await commands.frameEval(run, `document.activeElement?.tagName`)).not.toBe('INPUT')
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(await commands.frameEval(run, 'location.href')).toBe(href)
    await host.metrics
    const after = await commands.frameEval(run, state)
    expect(after).toMatchObject({ disabled: false, busy: null, amount: false, submit: false })
    // The live render draws the same fieldset, enabled: the form keeps its place and width.
    expect([after.left, after.top, after.width]).toEqual([before.left, before.top, before.width])
  })

  test.each([
    ['pl', 'pl-PL', 'deposit'],
    ['gr', 'el-GR', 'withdrawal'],
    ['gr', 'en-GR', 'deposit'],
  ])('%s/%s/%s: the first live render draws the prerendered text', async (market, locale, journey) => {
    const { run, url } = page(market, journey, `locale=${locale}`)
    host = embed(url, { channel: 'web', theme: 'light' }, 1000)
    // Everything but the session-dependent parts, which change on purpose (placeholder → live data).
    const copy = `(() => {
      const checkout = document.querySelector('[data-testid="checkout"]')?.cloneNode(true)
      if (!checkout) return null
      checkout.querySelectorAll('[data-testid="player-card"], [data-testid="bank-account"]').forEach((node) => node.remove())
      return checkout.textContent
    })()`
    await expect.poll(() => commands.frameEval(run, `!!document.querySelector('#root[data-server-rendered] [data-testid="checkout"]')`), { timeout: 5000 }).toBe(true)
    const prerendered = await commands.frameEval(run, copy)
    await commands.frameEval(run, `window.__prerendered = document.querySelector('[data-testid="checkout"]')`)
    await host.metrics
    expect(await commands.frameEval(run, `window.__prerendered.isConnected`)).toBe(false)
    expect(await commands.frameEval(run, copy)).toBe(prerendered)
    expect(await commands.frameEval(run, 'document.documentElement.lang')).toBe(locale)
    expect(await commands.frameEval(run, `document.querySelector('[data-testid="player-card"]').dataset.state`)).toBe('live')
  })

  test('Ready fires exactly once, after the upgrade, and metrics arrive', async () => {
    const { url } = page('br', 'deposit', 'locale=pt-BR')
    host = embed(url)
    const message = await host.metrics
    await new Promise((r) => setTimeout(r, 300))
    expect(host.messages.filter((m) => m.type === 'prerender-pay:ready')).toHaveLength(1)
    expect(message).toMatchObject({ variant: 'react-ssg', entry: 'ssg', page: { market: 'br', locale: 'pt-BR', journey: 'deposit' } })
    expect(message.metrics.readyFromHostStart).toBeGreaterThan(0)
  })

  test('URL settings win after the upgrade', async () => {
    const { run, url } = page('gr', 'deposit', 'locale=en-GR&method=card&theme=dark')
    host = embed(url, { channel: 'web', theme: 'light', preselectedMethod: 'e-wallet' })
    await host.metrics
    expect(await commands.frameEval(run, `document.querySelector('[data-testid="method-card"]').dataset.state`)).toBe('checked')
    expect(await commands.frameEval(run, `!!document.querySelector('[data-testid="form-card"]')`)).toBe(true)
    expect(await commands.frameEval(run, `document.documentElement.classList.contains('dark')`)).toBe(true)
  })

  test('every method is in the prerender entry: no method chunk is requested', async () => {
    const before = (await requestLog(`http://localhost:${port}`)).length
    host = embed(page('ro', 'deposit', 'locale=ro-RO').url)
    await host.metrics
    const log = (await requestLog(`http://localhost:${port}`)).slice(before).map((e) => e.path)
    expect(log.some((path) => /\/react-ssg\/ssg\/assets\/index-.*\.js/.test(path))).toBe(true)
    expect(log.filter((path) => /Form-.*\.js/.test(path))).toEqual([])
  })

  test('an unknown combination falls back to the SPA entry', async () => {
    host = embed(page('pl', 'deposit', 'locale=pt-BR').url)
    expect((await host.metrics).entry).toBe('spa')
  })
})
