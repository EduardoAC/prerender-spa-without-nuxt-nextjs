import { afterEach, describe, expect, inject, test } from 'vitest'
import { commands } from 'vitest/browser'
// ?raw: the source text, not the precompiled module the app imports.
import source from '../../src/translations/pl-PL.json?raw'
import { embed, type HostRun, requestLog } from './host'

declare module 'vitest/browser' {
  interface BrowserCommands {
    frameEval(urlPart: string, expression: string): Promise<any>
  }
}

type Tree = { [key: string]: string | Tree }
const messages = JSON.parse(source) as { title: { deposit: string } } & Tree
const keysOf = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [`${prefix}${key}`] : keysOf(value, `${prefix}${key}.`)))

const port = inject('previewPort')
const version = inject('version')
const page = (market: string, journey: string, query: string) => `http://${market}.localhost:${port}/vue-spa/v${version}/${journey}?${query}`

let run: HostRun | undefined
afterEach(() => run?.close())

describe('vue-spa start-up chain (built output)', () => {
  test('Ready fires exactly once and the metrics message arrives', async () => {
    run = embed(page('pl', 'deposit', 'locale=pl-PL&run=t1'))
    const message = await run.metrics
    await new Promise((r) => setTimeout(r, 300))
    expect(run.messages.filter((m) => m.type === 'prerender-pay:ready')).toHaveLength(1)
    expect(message).toMatchObject({ variant: 'vue-spa', entry: 'spa', runId: 't1', page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' } })
    expect(message.metrics.ready).toBeGreaterThan(message.metrics.ttfb)
    expect(message.metrics.readyFromHostStart).toBeGreaterThan(0)
    expect(message.metrics.lcp).toBeGreaterThan(0)
    // TBT and CLS ride along; INP and later CLS come after, from web-vitals, loaded only now.
    expect(message.metrics.tbt).toBeGreaterThanOrEqual(0)
    expect(message.metrics.cls).toBeGreaterThanOrEqual(0)
  })

  test('the sequence is hello → settings → API calls and translations → method chunk', async () => {
    const before = (await requestLog(`http://localhost:${port}`)).length
    run = embed(page('br', 'deposit', 'locale=pt-BR'))
    await run.metrics
    const log = (await requestLog(`http://localhost:${port}`)).slice(before).map((e) => e.path)
    const index = (pattern: RegExp) => log.findIndex((path) => pattern.test(path))
    const lastApi = Math.max(index(/\/api\/br\/player/), index(/\/api\/br\/eligibility/), index(/assets\/pt-BR-.*\.js/))
    expect(index(/\/api\/br\/player/)).toBeGreaterThan(index(/assets\/index-.*\.js/))
    // The page's own locale only: no other translations chunk is requested.
    expect(log.filter((path) => /assets\/[a-z]{2}-[A-Z]{2}-.*\.js/.test(path))).toEqual([expect.stringMatching(/assets\/pt-BR-/)])
    // The default method (instant-transfer) is its own chunk, requested only after the live calls.
    expect(index(/InstantTransferForm-.*\.js/)).toBeGreaterThan(lastApi)
    expect(index(/CardForm-.*\.js/)).toBe(-1)
  })

  test('?startup=serial: remote flags, then remote config, then the session calls, each waiting for the one before', async () => {
    const before = (await requestLog(`http://localhost:${port}`)).length
    run = embed(page('pl', 'deposit', 'locale=pl-PL&startup=serial'))
    const message = await run.metrics
    const log = (await requestLog(`http://localhost:${port}`)).slice(before)
    const at = (pattern: RegExp) => log.find((e) => pattern.test(e.path))?.at ?? Number.NaN
    // The preview adds 20 ms to every API call, so each awaited step starts at least that much after the one before.
    expect(at(/\/api\/pl\/config/) - at(/\/api\/flags/)).toBeGreaterThanOrEqual(15)
    expect(at(/\/api\/pl\/player/) - at(/\/api\/pl\/config/)).toBeGreaterThanOrEqual(15)
    expect(message.metrics.requests.byType.fetch).toBe(4)
    expect(Object.keys(message.metrics.stages ?? {})).toEqual(expect.arrayContaining(['flags:start', 'flags:end', 'config:start', 'config:end']))
  })

  test('?startup=fixed: the same four calls, started together after the handshake', async () => {
    const before = (await requestLog(`http://localhost:${port}`)).length
    run = embed(page('pl', 'deposit', 'locale=pl-PL&startup=fixed'))
    const message = await run.metrics
    const log = (await requestLog(`http://localhost:${port}`)).slice(before)
    const starts = [/\/api\/flags/, /\/api\/pl\/config/, /\/api\/pl\/player/, /\/api\/pl\/eligibility/].map((pattern) => log.find((e) => pattern.test(e.path))!.at)
    expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(15)
    expect(message.metrics.requests.byType.fetch).toBe(4)
    expect(message.metrics.stages?.['flags:end']).toBeUndefined()
  })

  test('two live calls; the translations and the method UI arrive as separate script chunks', async () => {
    run = embed(page('gr', 'deposit', 'locale=en-GR'))
    const metrics = (await run.metrics).metrics
    expect(metrics.requests.byType.fetch).toBe(2)
    expect(metrics.jsFiles).toBeGreaterThanOrEqual(4)
  })

  test('slow translations: the skeleton stays, no raw key is ever in the page, Ready fires once', async () => {
    await fetch(`http://localhost:${port}/__translations-delay?ms=1500`)
    try {
      const runId = `slow-i18n-${Date.now()}`
      run = embed(page('pl', 'deposit', `locale=pl-PL&run=${runId}`))
      let ready = false
      const metrics = run.metrics.then((message) => {
        ready = true
        return message
      })
      // Sample the frame until Ready: what is on screen, and every text node, hidden ones included.
      const probe = `({ skeleton: !!document.querySelector('[data-testid="skeleton"]'), checkout: !!document.querySelector('[data-testid="checkout"]'), text: document.body.textContent })`
      const samples: { skeleton: boolean; checkout: boolean; text: string }[] = []
      while (!ready) {
        const sample = await commands.frameEval(runId, probe).catch(() => null)
        if (sample) samples.push(sample)
        await new Promise((r) => setTimeout(r, 50))
      }
      const message = await metrics
      await new Promise((r) => setTimeout(r, 300))
      const keys = keysOf(messages)
      expect(samples.length).toBeGreaterThan(10)
      // While the translations are on their way: the skeleton, and no checkout at all.
      expect(samples.filter((s) => s.skeleton && !s.checkout).length).toBeGreaterThan(10)
      for (const sample of samples) expect(keys.filter((key) => sample.text.includes(key))).toEqual([])
      const text = await commands.frameEval(runId, 'document.body.textContent')
      expect(keys.filter((key) => text.includes(key))).toEqual([])
      expect(text).toContain(messages.title.deposit)
      expect(message.metrics.ready).toBeGreaterThan(1500)
      expect(run.messages.filter((m) => m.type === 'prerender-pay:ready')).toHaveLength(1)
    } finally {
      await fetch(`http://localhost:${port}/__translations-delay?ms=0`)
    }
  })

  test('a slow host delays Ready by the reply delay: the handshake is sequential', async () => {
    run = embed(page('ro', 'deposit', 'locale=ro-RO'), { channel: 'web', theme: 'light' }, 600)
    const metrics = (await run.metrics).metrics
    expect(metrics.ready).toBeGreaterThan(600)
  })
})
