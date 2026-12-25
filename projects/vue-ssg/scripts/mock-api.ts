// The mock API from fixtures/, as a tiny Node middleware. The edge server
// serves the same routes in the full demo; this copy keeps the project
// runnable on its own (dev server, preview server, browser tests).
//
//   GET /api/{market}/player
//   GET /api/{market}/eligibility?journey={journey}
//
// Translations aren't an API: they're part of each app's source and build.
import { existsSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'

export type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void

export function mockApi(fixtures: string, { latencyMs = 0 }: { latencyMs?: number } = {}): Middleware {
  return (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const player = /^\/api\/([a-z]+)\/player$/.exec(url.pathname)
    const eligibility = /^\/api\/([a-z]+)\/eligibility$/.exec(url.pathname)
    if (!player && !eligibility) return next()
    const file = player
      ? join(fixtures, 'player', `${player[1]}.json`)
      : join(fixtures, 'eligibility', `${eligibility?.[1]}-${url.searchParams.get('journey') ?? 'deposit'}.json`)
    setTimeout(() => {
      if (!existsSync(file)) {
        res.writeHead(404, { 'content-type': 'application/json' })
        return res.end('{"error":"not found"}')
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(readFileSync(file))
    }, latencyMs)
  }
}
