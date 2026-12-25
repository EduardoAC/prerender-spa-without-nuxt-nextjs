import { afterEach, describe, expect, inject, test } from 'vitest'
import { commands } from 'vitest/browser'
import { embed, type HostRun } from './host'

declare module 'vitest/browser' {
  interface BrowserCommands {
    frameEval(urlPart: string, expression: string): Promise<any>
    consoleMessages(): Promise<string[]>
  }
}

const port = inject('serverPort')
let runs = 0
function page(market: string, query: string) {
  const run = `ssr-${Date.now()}-${runs++}`
  return { run, url: `http://${market}.localhost:${port}/react-ssr/index-v1.2.0.html?${query}&run=${run}` }
}

let host: HostRun | undefined
afterEach(() => host?.close())

describe('react-ssr in the browser (built server)', () => {
  test('Ready fires once, after hydration and the handshake; metrics arrive', async () => {
    host = embed(page('pl', 'locale=pl-PL&page=deposit').url)
    const message = await host.metrics
    await new Promise((r) => setTimeout(r, 300))
    expect(host.messages.filter((m) => m.type === 'acme:ready')).toHaveLength(1)
    expect(message).toMatchObject({ variant: 'react-ssr', entry: 'ssr', page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' } })
    expect(message.metrics.readyFromHostStart).toBeGreaterThan(0)
  })

  test('hydration: the server markup is kept, not replaced, and the card SDK mounts in the browser', async () => {
    const { run, url } = page('pl', 'locale=pl-PL&page=deposit&method=card')
    host = embed(url)
    await expect.poll(() => commands.frameEval(run, `!!document.querySelector('[data-testid="form-card"]')`), { timeout: 10_000 }).toBe(true)
    await commands.frameEval(run, `window.__held = document.querySelector('[data-testid="player-card"]')`)
    await host.metrics
    expect(await commands.frameEval(run, `window.__held.isConnected`)).toBe(true)
    await expect.poll(() => commands.frameEval(run, `document.querySelector('[data-card-sdk]')?.dataset.cardSdk`)).toBe('mounted@3.1.0')
  })

  test('the data came with the HTML: the browser makes no API calls', async () => {
    host = embed(page('br', 'locale=pt-BR&page=deposit').url)
    const { metrics } = await host.metrics
    expect(metrics.requests.byType.fetch ?? 0).toBe(0)
  })

  test('hydrates with the translations from the RSC payload: no translations request, no hydration warning', async () => {
    await commands.consoleMessages() // start listening
    for (const [market, locale] of [['pl', 'pl-PL'], ['gr', 'el-GR'], ['gr', 'en-GR']] as const) {
      const { run, url } = page(market, `locale=${locale}&page=deposit`)
      host = embed(url)
      await host.metrics
      expect(await commands.frameEval(run, `performance.getEntriesByType('resource').filter((entry) => /\\/i18n\\/|\\/translations\\/|-[a-z]{2}-[A-Z]{2}\\.json/.test(entry.name)).length`)).toBe(0)
      expect(await commands.frameEval(run, 'document.documentElement.lang')).toBe(locale)
      // The collector really hears the cross-origin frame, so an empty list below means something.
      await commands.frameEval(run, `console.warn('acme-console-probe ${locale}')`)
      await expect.poll(() => commands.consoleMessages()).toContain(`warning: acme-console-probe ${locale}`)
      host.close()
      host = undefined
    }
    expect((await commands.consoleMessages()).filter((line) => /hydrat|mismatch|Minified React error|i18n/i.test(line))).toEqual([])
  })

  test('visible before usable: a slow host delays Ready, not LCP', async () => {
    host = embed(page('ro', 'locale=ro-RO&page=deposit').url, { channel: 'web', theme: 'light' }, 1200)
    const { metrics } = await host.metrics
    expect(metrics.ready).toBeGreaterThan(1200)
    expect(metrics.lcp).toBeLessThan(metrics.ready - 800)
  })

  test('URL settings win over the host after hydration', async () => {
    const { run, url } = page('gr', 'locale=en-GR&page=deposit&method=card&theme=dark')
    host = embed(url, { channel: 'web', theme: 'light', preselectedMethod: 'bank-transfer' })
    await host.metrics
    expect(await commands.frameEval(run, `document.querySelector('[data-testid="method-card"]').dataset.state`)).toBe('checked')
    expect(await commands.frameEval(run, `document.documentElement.classList.contains('dark')`)).toBe(true)
  })

  test('without a URL method, the host preselection applies', async () => {
    const { run, url } = page('pl', 'locale=pl-PL&page=deposit')
    host = embed(url, { channel: 'web', theme: 'light', preselectedMethod: 'e-wallet' })
    await host.metrics
    await expect.poll(() => commands.frameEval(run, `document.querySelector('[data-testid="method-e-wallet"]').dataset.state`)).toBe('checked')
  })
})
