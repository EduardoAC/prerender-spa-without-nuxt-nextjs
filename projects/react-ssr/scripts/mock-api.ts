// The mock API from fixtures/, as a tiny Node middleware. The edge server
// serves the same routes in the full demo; this copy keeps the project
// runnable on its own (dev server, preview server, browser tests).
//
//   GET /api/{market}/player
//   GET /api/{market}/eligibility?journey={journey}
//   GET /i18n/{locale}.json
import { existsSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'

export type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void

/** `i18nDelayMs` adds time to translation responses only, read per request (tests use it to slow one call of the parallel group). */
export function mockApi(fixtures: string, { latencyMs = 0, i18nDelayMs = () => 0 }: { latencyMs?: number; i18nDelayMs?: () => number } = {}): Middleware {
  return (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const player = /^\/api\/([a-z]+)\/player$/.exec(url.pathname)
    const eligibility = /^\/api\/([a-z]+)\/eligibility$/.exec(url.pathname)
    const i18n = /^\/i18n\/([a-zA-Z-]+)\.json$/.exec(url.pathname)
    if (!player && !eligibility && !i18n) return next()
    const file = player
      ? join(fixtures, 'player', `${player[1]}.json`)
      : eligibility
        ? join(fixtures, 'eligibility', `${eligibility[1]}-${url.searchParams.get('journey') ?? 'deposit'}.json`)
        : join(fixtures, 'i18n', `${i18n?.[1]}.json`)
    setTimeout(() => {
      if (!existsSync(file)) {
        res.writeHead(404, { 'content-type': 'application/json' })
        return res.end('{"error":"not found"}')
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(readFileSync(file))
    }, latencyMs + (i18n ? i18nDelayMs() : 0))
  }
}
