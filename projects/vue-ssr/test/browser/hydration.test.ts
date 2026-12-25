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
function page(market: string, journey: string, query: string) {
  const run = `ssr-${Date.now()}-${runs++}`
  return { run, url: `http://${market}.localhost:${port}/vue-ssr/v1.2.0/${journey}?${query}&run=${run}` }
}

let host: HostRun | undefined
afterEach(() => host?.close())

describe('vue-ssr in the browser (built server)', () => {
  test('Ready fires once, after hydration and the handshake; metrics arrive', async () => {
    host = embed(page('pl', 'deposit', 'locale=pl-PL').url)
    const message = await host.metrics
    await new Promise((r) => setTimeout(r, 300))
    expect(host.messages.filter((m) => m.type === 'prerender-pay:ready')).toHaveLength(1)
    expect(message).toMatchObject({ variant: 'vue-ssr', entry: 'ssr', page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' } })
    expect(message.metrics.readyFromHostStart).toBeGreaterThan(0)
  })

  test('the data came with the HTML: the browser makes no API calls, only the translations request', async () => {
    const { run, url } = page('br', 'deposit', 'locale=pt-BR')
    host = embed(url)
    const { metrics } = await host.metrics
    expect(metrics.requests.byType.fetch ?? 0).toBe(1)
    expect(await commands.frameEval(run, `performance.getEntriesByType('resource').filter((entry) => entry.name.includes('/api/')).length`)).toBe(0)
  })

  test("hydrates with the locale's messages: one request to the module's messages route, no hydration warning", async () => {
    await commands.consoleMessages() // start listening
    for (const [market, locale] of [['pl', 'pl-PL'], ['gr', 'el-GR'], ['gr', 'en-GR']] as const) {
      const { run, url } = page(market, 'deposit', `locale=${locale}`)
      host = embed(url)
      await host.metrics
      const translations = await commands.frameEval(run, `performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => /_i18n|messages\\.json|\\/i18n\\//.test(name))`)
      expect(translations).toEqual([expect.stringMatching(new RegExp(`/vue-ssr/_i18n/[0-9a-f]{8}/${locale}/messages\\.json$`))])
      expect(await commands.frameEval(run, 'document.documentElement.lang')).toBe(locale)
      // The collector really hears the cross-origin frame, so an empty list below means something.
      await commands.frameEval(run, `console.warn('prerender-pay-console-probe ${locale}')`)
      await expect.poll(() => commands.consoleMessages()).toContain(`warning: prerender-pay-console-probe ${locale}`)
      host.close()
      host = undefined
    }
    expect((await commands.consoleMessages()).filter((line) => /hydrat|mismatch|i18n|intlify/i.test(line))).toEqual([])
  })

  test("text the server didn't render is translated too: another method's form, after hydration", async () => {
    const { run, url } = page('pl', 'deposit', 'locale=pl-PL')
    host = embed(url)
    await host.metrics
    expect(await commands.frameEval(run, `!!document.querySelector('[data-testid="form-card"]')`)).toBe(false)
    await commands.frameEval(run, `document.querySelector('[data-testid="method-card"]').click()`)
    await expect.poll(() => commands.frameEval(run, `document.querySelector('[data-testid="form-card"]')?.textContent ?? ''`)).toContain('Dane karty zbiera bezpieczne pole dostawcy kart.')
    expect(await commands.frameEval(run, 'document.body.textContent')).not.toContain('card.secure')
  })

  test('visible before usable: a slow host delays Ready, not LCP', async () => {
    host = embed(page('ro', 'deposit', 'locale=ro-RO').url, { channel: 'web', theme: 'light' }, 1200)
    const { metrics } = await host.metrics
    expect(metrics.ready).toBeGreaterThan(1200)
    expect(metrics.lcp).toBeLessThan(metrics.ready - 800)
  })

  test('URL settings win over the host after hydration', async () => {
    const { run, url } = page('gr', 'deposit', 'locale=en-GR&method=card&theme=dark')
    host = embed(url, { channel: 'web', theme: 'light', preselectedMethod: 'bank-transfer' })
    await host.metrics
    expect(await commands.frameEval(run, `document.querySelector('[data-testid="method-card"]').dataset.state`)).toBe('checked')
    expect(await commands.frameEval(run, `document.documentElement.classList.contains('dark')`)).toBe(true)
  })

  test('without a URL method, the host preselection applies', async () => {
    const { run, url } = page('pl', 'deposit', 'locale=pl-PL')
    host = embed(url, { channel: 'web', theme: 'light', preselectedMethod: 'e-wallet' })
    await host.metrics
    await expect.poll(() => commands.frameEval(run, `document.querySelector('[data-testid="method-e-wallet"]').dataset.state`)).toBe('checked')
  })
})
