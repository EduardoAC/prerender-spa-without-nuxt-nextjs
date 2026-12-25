#!/usr/bin/env node
// Starts the built Next.js app (.next/) on PORT, 3002 by default, through a
// small custom server whose only job is the `Server-Timing` header:
//   render;dur = request in → response headers out (the whole server render)
//   api;dur    = time the page spent waiting for player, eligibility and i18n
// The showcase reads `render` as the SSR server time.
//
//   API_BASE=http://127.0.0.1:8080 pnpm start   → server-side calls go to the edge's mock API
//   pnpm start                                  → server-side calls use this app's own mock routes
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import type { ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'
import next from 'next'

const dir = fileURLToPath(new URL('..', import.meta.url))
if (!existsSync(new URL('../.next/BUILD_ID', import.meta.url))) {
  console.error('.next/ is missing: run `pnpm run build` first.')
  process.exit(1)
}
const port = Number(process.env.PORT ?? 3002)
process.env.PORT = String(port)
process.env.NEXT_TELEMETRY_DISABLED = '1'

// Shared with src/checkout/server-timing.ts, which records the API wait per request id.
const timings = ((globalThis as { __prerenderPayServerTiming?: Map<string, number> }).__prerenderPayServerTiming ??= new Map<string, number>())
const app = next({ dev: false, dir, port, hostname: '127.0.0.1' })
const handle = app.getRequestHandler()
await app.prepare()

createServer((req, res) => {
  const started = performance.now()
  const id = randomUUID()
  req.headers['x-prerender-pay-request-id'] = id
  const writeHead = res.writeHead
  res.writeHead = function (this: ServerResponse, ...args: unknown[]) {
    const type = String(res.getHeader('content-type') ?? '')
    if (type.startsWith('text/html')) {
      const parts = [`render;dur=${(performance.now() - started).toFixed(1)}`]
      const api = timings.get(id)
      if (api !== undefined) parts.push(`api;dur=${api.toFixed(1)}`)
      res.setHeader('server-timing', parts.join(', '))
    }
    timings.delete(id)
    return writeHead.apply(this, args as Parameters<ServerResponse['writeHead']>)
  } as ServerResponse['writeHead']
  res.on('close', () => timings.delete(id))
  void handle(req, res)
}).listen(port, () => console.log(`react-ssr on http://localhost:${port}/react-ssr/v1.2.0/deposit?locale=pl-PL (market from the host: http://pl.localhost:${port}/…)`))
