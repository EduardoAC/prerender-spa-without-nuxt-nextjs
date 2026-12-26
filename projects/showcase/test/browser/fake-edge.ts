// A stand-in for the edge server, for the showcase's browser tests: it serves
// the built showcase (dist/), the edge control API, build reports, and a
// scripted checkout per variant that speaks the real protocol (hello →
// settings → Ready → metrics), so the host role is tested end to end.
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = fileURLToPath(new URL('../../dist/', import.meta.url))
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' } as const
const mimeFor = (file: string): string => (MIME as Record<string, string | undefined>)[extname(file)] ?? 'application/octet-stream'
const STRATEGY: Record<string, number> = { spa: 1, ssg: 2, ssr: 3 }

const checkout = (variant: string): string => `<!doctype html><html lang="en"><body><p>${variant}</p><script>
const variant = ${JSON.stringify(variant)}
const run = new URLSearchParams(location.search).get('run')
const strategy = variant.split('-')[1]
parent.postMessage({ type: 'prerender-pay:hello', variant, version: '1.2.0' }, '*')
addEventListener('message', (event) => {
  if (event.data?.type !== 'prerender-pay:settings') return
  const ready = Math.round(performance.now())
  const metrics = {
    ttfb: 10, fcp: 20, lcp: strategy === 'spa' ? ready : 30, ready, readyFromHostStart: Date.now() - event.data.settings.hostStartTime,
    requests: { total: 5, byType: { document: 1, script: 2, css: 1, fetch: 1, font: 0, img: 0, other: 0 } },
    transferBytes: { total: 5120, byType: { document: 1024, script: 2048, css: 1024, fetch: 1024, font: 0, img: 0, other: 0 } },
    decodedBytes: { total: 5120, byType: { document: 1024, script: 2048, css: 1024, fetch: 1024, font: 0, img: 0, other: 0 } },
    htmlBytes: 1024, jsFiles: 2, jsBytes: 2048, ...(strategy === 'ssr' ? { serverTimingMs: 15 } : {}),
    stages: { 'handshake:start': 5, 'handshake:end': Math.max(6, ready - 1), ready },
    // Rated by the showcase: TBT good, CLS needs improvement.
    tbt: 120, cls: 0.12,
  }
  parent.postMessage({ type: 'prerender-pay:ready', variant }, '*')
  parent.postMessage({ type: 'prerender-pay:metrics', variant, runId: run, page: { market: 'pl', locale: 'pl-PL', journey: 'deposit' }, metrics }, '*')
  // As web-vitals does after an interaction: INP 260 ms is "needs improvement".
  setTimeout(() => parent.postMessage({ type: 'prerender-pay:vitals', variant, entry: strategy, runId: run, inp: 260, cls: 0.12 }, '*'), 50)
})
</script></body></html>`

export interface FakeEdge {
  port: number
  sessions: Array<Record<string, unknown>>
  close(): Promise<void>
}

export function startFakeEdge(): Promise<FakeEdge> {
  const sessions: FakeEdge['sessions'] = []
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const send = (status: number, type: string, body: string | Buffer) => (res.writeHead(status, { 'content-type': type }), res.end(body))
    if (url.pathname === '/__edge/profiles') return send(200, MIME['.json'], JSON.stringify({ none: { edge: 0, origin: 0, server: 0, label: 'No added latency' }, 'high-latency': { edge: 20, origin: 100, server: 5, label: 'High latency' } }))
    // For the tests: every session the showcase sent, in order.
    if (url.pathname === '/__edge/sessions') return (res.writeHead(200, { 'content-type': MIME['.json']!, 'access-control-allow-origin': '*' }), res.end(JSON.stringify(sessions)))
    if (url.pathname === '/__edge/session') {
      let body = ''
      req.on('data', (chunk: Buffer) => (body += chunk))
      req.on('end', () => (sessions.push(JSON.parse(body || '{}')), send(200, MIME['.json'], body || '{}')))
      return
    }
    const variant = /^\/((?:vue|react)-(?:spa|ssg|ssr))\/(.+)$/.exec(url.pathname)
    if (variant?.[2] === 'build-report.json') {
      const strategy = variant[1]?.split('-')[1] ?? ''
      return send(200, MIME['.json'], JSON.stringify({ variant: variant[1], version: '1.2.0', strategy, pages: strategy === 'ssg' ? 10 : strategy === 'spa' ? 1 : 0, buildMs: 1000 * (STRATEGY[strategy] ?? 0), distBytes: 1024 * 100, builtAt: '' }))
    }
    if (variant) return send(200, MIME['.html'], checkout(variant[1] ?? ''))
    const file = join(dist, url.pathname === '/' ? 'index.html' : url.pathname)
    if (!file.startsWith(dist) || !existsSync(file)) return send(404, 'text/plain', 'not found')
    send(200, mimeFor(file), readFileSync(file))
  })
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ port: (server.address() as AddressInfo).port, sessions, close: () =>
        new Promise((r) => {
          server.close(() => r())
          // close() waits for every open connection, and the test browser keeps some open
          // (13 at the end of a run) until it shuts down, which is after this teardown: if
          // one is mid-request, the run never exits. The tests are done, so drop them all.
          server.closeAllConnections()
        }),
    })),
  )
}
