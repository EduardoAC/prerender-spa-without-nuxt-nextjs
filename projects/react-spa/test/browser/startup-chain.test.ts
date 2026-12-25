import { afterEach, describe, expect, inject, test } from 'vitest'
import { embed, type HostRun, requestLog } from './host'

const port = inject('previewPort')
const version = inject('version')
const page = (market: string, query: string) => `http://${market}.localhost:${port}/react-spa/index-v${version}.html?${query}`

let run: HostRun | undefined
afterEach(() => run?.close())

describe('react-spa start-up chain (built output)', () => {
  test('Ready fires exactly once and the metrics message arrives', async () => {
    run = embed(page('pl', 'locale=pl-PL&page=deposit&run=t1'))
    const message = await run.metrics
    await new Promise((r) => setTimeout(r, 300))
    expect(run.messages.filter((m) => m.type === 'acme:ready')).toHaveLength(1)
    expect(message).toMatchObject({ variant: 'react-spa', entry: 'spa', runId: 't1', page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' } })
    expect(message.metrics.ready).toBeGreaterThan(message.metrics.ttfb)
    expect(message.metrics.readyFromHostStart).toBeGreaterThan(0)
    expect(message.metrics.lcp).toBeGreaterThan(0)
  })

  test('the sequence is hello → settings → API calls → method chunk', async () => {
    const before = (await requestLog(`http://localhost:${port}`)).length
    run = embed(page('br', 'locale=pt-BR&page=deposit'))
    await run.metrics
    const log = (await requestLog(`http://localhost:${port}`)).slice(before).map((e) => e.path)
    const index = (pattern: RegExp) => log.findIndex((path) => pattern.test(path))
    const lastApi = Math.max(index(/\/api\/br\/player/), index(/\/api\/br\/eligibility/), index(/\/i18n\/pt-BR/))
    expect(index(/\/api\/br\/player/)).toBeGreaterThan(index(/assets\/index-.*\.js/))
    // The default method (instant-transfer) is its own chunk, requested only after the live calls.
    expect(index(/InstantTransferForm-.*\.js/)).toBeGreaterThan(lastApi)
    expect(index(/CardForm-.*\.js/)).toBe(-1)
  })

  test('three live calls, and the method UI arrives as separate script chunks', async () => {
    run = embed(page('gr', 'locale=en-GR&page=deposit'))
    const metrics = (await run.metrics).metrics
    expect(metrics.requests.byType.fetch).toBe(3)
    expect(metrics.jsFiles).toBeGreaterThanOrEqual(3)
  })

  test('a slow host delays Ready by the reply delay: the handshake is sequential', async () => {
    run = embed(page('ro', 'locale=ro-RO&page=deposit'), { channel: 'web', theme: 'light' }, 600)
    const metrics = (await run.metrics).metrics
    expect(metrics.ready).toBeGreaterThan(600)
  })
})
