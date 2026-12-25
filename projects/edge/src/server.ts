#!/usr/bin/env node
// Local edge server: plays the role of CloudFront + S3 (+ the SSR origins) on
// http://localhost:8080, with no dependencies.
//
// - Also serves HTTPS (443, or 8443 when 443 is taken) when .certs/ holds a
//   certificate, so the production host names work locally:
//   https://checkout.prerender-pay.pl/vue-ssg/deposit?locale=en-GB. See
//   scripts/setup-local-domains.ts.
// - Runs the real CloudFront Function file (src/cloudfront-function.js) on
//   every request, exactly as the viewer-request trigger does in AWS.
// - Serves static targets (a prefix → a dist folder) and proxies SSR targets.
// - Serves the mock API from fixtures/.
// - Adds latency per network profile (none, low-latency, high-latency) and per
//   destination: the CDN edge (static files, SSR assets), the origin (the API
//   and SSR documents), or the SSR server's own calls to the API. Selected by
//   the `x-prerender-pay-profile` cookie or by the session the showcase sets.
// - Supports a cold mode: `Cache-Control: no-store` everywhere.
// - Logs each request with its variant.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import type { IncomingMessage, OutgoingHttpHeaders, RequestListener, Server, ServerResponse } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { TLSSocket } from 'node:tls'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

/** One CloudFront viewer-request event, as much of it as the function reads. */
export interface EdgeEvent {
  version: '1.0'
  context: { eventType: 'viewer-request' }
  viewer: { ip: string }
  request: EdgeRequest
}
export interface EdgeRequest {
  method: string | undefined
  uri: string
  querystring: Record<string, { value: string }>
  headers: Record<string, { value: string }>
  cookies: Record<string, never>
}
export type EdgeFunction = (event: EdgeEvent) => EdgeRequest

export interface Target {
  prefix: string
  type?: 'static' | 'proxy'
  /** Static targets: the dist folder, resolved against the config file. */
  root?: string
  /** Proxy targets: the origin URL. */
  target?: string
  /**
   * Proxy targets: path prefixes (after the target prefix) a CDN would cache,
   * such as Nuxt's `_nuxt/` or Next.js's `_next/static/`. They get the edge's
   * latency; everything else a proxy target answers goes to the origin.
   */
  edgeCached?: string[]
}
export interface EdgeConfig {
  port?: number
  /**
   * The variant that answers page paths at the root (`/deposit`, `/v1.2.0/deposit`),
   * as one checkout does at the root of a production distribution. Here the
   * showcase owns `/` itself, so only rewritten page paths go to this variant.
   */
  rootCheckout?: string
  targets: Target[]
  fixtures: string
}

export type ProfileName = 'none' | 'low-latency' | 'high-latency'
export interface Session {
  profile: ProfileName
  cache: 'warm' | 'cold'
}

const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = join(here, '..')

/** Where a request goes, which sets its round trip. */
export type Destination = 'edge' | 'origin' | 'server'

/**
 * Network profiles: one simulated round trip per request, by destination.
 * - edge: browser → CDN edge, for static files (HTML, JS, CSS) and SSR assets;
 * - origin: browser → the one region with the API and the SSR servers, for API
 *   calls and SSR documents;
 * - server: SSR server → API, in the same region.
 * A far market has a CDN edge nearby but the origin far away, so a static page
 * pays the edge's round trip and an SSR page the origin's.
 */
export const PROFILES: Record<ProfileName, Record<Destination, number> & { label: string }> = {
  none: { edge: 0, origin: 0, server: 0, label: 'No added latency' },
  'low-latency': { edge: 10, origin: 20, server: 2, label: 'Low latency (~20 ms to the origin, ~10 ms to the CDN edge)' },
  'high-latency': { edge: 20, origin: 100, server: 5, label: 'High latency (~100 ms to the origin, ~20 ms to the CDN edge)' },
}

const MIME: Record<string, string | undefined> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

/** Load the CloudFront Function exactly as CloudFront would: one script, one `handler`. */
export function loadEdgeFunction(file: string = join(here, 'cloudfront-function.js')): EdgeFunction {
  const context = vm.createContext({})
  vm.runInContext(`${readFileSync(file, 'utf8')}\n;globalThis.handler = handler;`, context, { filename: file })
  return context.handler as EdgeFunction
}

/** Build the viewer-request event CloudFront hands to the function. */
export function toEdgeEvent(req: IncomingMessage, url: URL): EdgeEvent {
  const querystring: EdgeRequest['querystring'] = {}
  for (const [key, value] of url.searchParams) if (!(key in querystring)) querystring[key] = { value }
  const headers: EdgeRequest['headers'] = {}
  for (const [key, value] of Object.entries(req.headers)) headers[key] = { value: String(value) }
  return { version: '1.0', context: { eventType: 'viewer-request' }, viewer: { ip: '127.0.0.1' }, request: { method: req.method, uri: url.pathname, querystring, headers, cookies: {} } }
}

export function loadConfig(file: string = process.env.EDGE_CONFIG ?? join(projectRoot, 'edge.config.json')): EdgeConfig {
  const config: { port?: number; rootCheckout?: string; targets?: Target[]; fixtures?: string } = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { targets: [] }
  const base = dirname(file)
  const targets = (config.targets ?? []).map((target) => ({
    ...target,
    prefix: (target.prefix ?? '').replace(/^\/|\/$/g, ''),
    root: target.root ? resolve(base, target.root) : undefined,
  }))
  return { ...config, targets, fixtures: resolve(base, config.fixtures ?? 'fixtures') }
}

const parseCookies = (header = ''): Record<string, string> =>
  Object.fromEntries(header.split(';').map((part) => part.trim().split('=')).filter(([k]) => k).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]))

const sleep = (ms: number): Promise<void> => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve())

const isProfile = (name: string | undefined): name is ProfileName => name !== undefined && Object.hasOwn(PROFILES, name)

export function createEdgeServer(
  options: { config?: EdgeConfig; edgeFunction?: EdgeFunction; log?: (line: string) => void; session?: Partial<Session> } = {},
): { server: Server; handler: RequestListener; session: Session } {
  const config = options.config ?? loadConfig()
  const edgeFunction = options.edgeFunction ?? loadEdgeFunction()
  const log = options.log ?? ((line) => console.log(line))
  /** Server-wide defaults. The showcase sets them, because cookies on localhost don't reach {market}.localhost iframes. */
  const session: Session = { profile: 'none', cache: 'warm', ...(options.session ?? {}) }

  // Longest prefix first, the root ('') last.
  const targets = [...config.targets].sort((a, b) => b.prefix.length - a.prefix.length)
  const targetFor = (pathname: string): Target | undefined =>
    targets.find((t) => t.prefix === '' || pathname === `/${t.prefix}` || pathname.startsWith(`/${t.prefix}/`))

  const handler: RequestListener = async (req, res) => {
    const started = Date.now()
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    const cookies = parseCookies(req.headers.cookie)
    const fromCookie = cookies['x-prerender-pay-profile']
    const profileName: ProfileName = isProfile(fromCookie) ? fromCookie : session.profile
    const profile = PROFILES[profileName]
    const cold = (cookies['x-prerender-pay-cache'] ?? session.cache) === 'cold'
    const fromServer = req.headers['x-prerender-pay-origin'] === 'server'
    let variant = 'edge'
    let rewritten: string | null = null
    const finish = (status: number) =>
      log(`[edge] ${status} ${req.method} ${url.host}${url.pathname}${url.search}${rewritten ? ` → ${rewritten}` : ''}  (${variant}, ${profileName}${cold ? ', cold' : ''}, ${Date.now() - started} ms)`)
    res.on('finish', () => finish(res.statusCode))

    // The control API is the demo's, not the page's: no added latency.
    if (url.pathname.startsWith('/__edge/')) return handleControl(req, res, url, session)
    if (url.pathname.startsWith('/api/')) {
      variant = 'api'
      // One round trip: to the origin from the browser, or within the region from an SSR server.
      await sleep(profile[fromServer ? 'server' : 'origin'])
      return serveApi(res, url, config.fixtures, cold)
    }

    // Viewer request: the CloudFront Function decides which file to serve.
    const request = edgeFunction(toEdgeEvent(req, url))
    if (request.uri !== url.pathname) rewritten = request.uri
    // A page path at the root: the function rewrote it to /ssg/… or the SPA
    // entry. Serve it from the root checkout, not from the showcase.
    if (rewritten && config.rootCheckout && targetFor(request.uri)?.prefix === '') request.uri = rewritten = `/${config.rootCheckout}${request.uri}`

    const target = targetFor(request.uri)
    if (!target) return send(res, 404, 'text/plain; charset=utf-8', `No target for ${request.uri}\n`)
    variant = target.prefix || 'root'
    // One round trip: static files from the CDN edge; for SSR, its assets from the edge and everything else from the origin.
    await sleep(profile[destinationOf(target, request.uri)])
    if (target.type === 'proxy') return proxy(req, res, target, url)
    return serveStatic(req, res, target, request.uri, cold, () => (rewritten = `${rewritten ?? url.pathname} ⇢ SPA fallback`))
  }
  // One handler, so HTTP and HTTPS behave the same.
  return { server: createServer(handler), handler, session }
}

/** Where a request for `uri` on `target` goes: the CDN edge, or the origin. */
export function destinationOf(target: Target, uri: string): Destination {
  if (target.type !== 'proxy') return 'edge'
  const rest = uri.slice(target.prefix.length + 2)
  return (target.edgeCached ?? []).some((path) => rest.startsWith(path)) ? 'edge' : 'origin'
}

/** The certificate for HTTPS: `.certs/cert.pem` and `.certs/key.pem` (or EDGE_CERTS), made by mkcert. */
export function loadTls(dir: string = process.env.EDGE_CERTS ?? join(projectRoot, '.certs')): { cert: Buffer; key: Buffer } | null {
  const cert = join(dir, 'cert.pem')
  const key = join(dir, 'key.pem')
  return existsSync(cert) && existsSync(key) ? { cert: readFileSync(cert), key: readFileSync(key) } : null
}

function handleControl(req: IncomingMessage, res: ServerResponse, url: URL, session: Session): void {
  if (url.pathname === '/__edge/health') return sendJson(res, 200, { ok: true })
  if (url.pathname === '/__edge/profiles') return sendJson(res, 200, PROFILES)
  if (url.pathname === '/__edge/session') {
    if (req.method === 'POST') {
      let body = ''
      req.on('data', (chunk: Buffer) => (body += chunk))
      req.on('end', () => {
        try {
          const next: { profile?: string; cache?: string } = JSON.parse(body || '{}')
          if (isProfile(next.profile)) session.profile = next.profile
          if (next.cache === 'cold' || next.cache === 'warm') session.cache = next.cache
          sendJson(res, 200, session)
        } catch {
          sendJson(res, 400, { error: 'invalid JSON' })
        }
      })
      return
    }
    return sendJson(res, 200, session)
  }
  return sendJson(res, 404, { error: 'unknown control endpoint' })
}

function serveApi(res: ServerResponse, url: URL, fixtures: string, cold: boolean): void {
  const player = /^\/api\/([a-z]+)\/player$/.exec(url.pathname)
  const eligibility = /^\/api\/([a-z]+)\/eligibility$/.exec(url.pathname)
  let file: string | null = null
  if (player) file = join(fixtures, 'player', `${player[1]}.json`)
  else if (eligibility) file = join(fixtures, 'eligibility', `${eligibility[1]}-${url.searchParams.get('journey') ?? 'deposit'}.json`)
  if (!file || !existsSync(file)) return sendJson(res, 404, { error: 'not found' })
  res.writeHead(200, {
    'content-type': MIME['.json'],
    // Session data is never cached. (Translations aren't an API: each app
    // ships them as part of its build, served with the other hashed assets.)
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'timing-allow-origin': '*',
  })
  createReadStream(file).pipe(res)
}

function serveStatic(req: IncomingMessage, res: ServerResponse, target: Target, uri: string, cold: boolean, onFallback: () => void): void {
  if (!target.root || !existsSync(target.root)) {
    return send(res, 404, 'text/plain; charset=utf-8', `${target.prefix || 'root'} is not built yet (${target.root}). Run its build first.\n`)
  }
  const relative = decodeURIComponent(uri.slice(target.prefix ? target.prefix.length + 1 : 0)) || '/'
  const root = target.root
  let file = normalize(join(root, relative))
  if (!file.startsWith(root + sep) && file !== root) return send(res, 403, 'text/plain', 'forbidden\n')
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
  if (!existsSync(file)) {
    // A document the build doesn't have (an unknown version, a deep link):
    // fall back to the SPA entry of this prefix. The SPA is always the fallback.
    const isDocument = !extname(file) || extname(file) === '.html'
    const spa = join(root, 'index.html')
    if (!isDocument || !existsSync(spa)) return send(res, 404, 'text/plain; charset=utf-8', 'not found\n')
    onFallback()
    file = spa
  }
  const stats = statSync(file)
  const ext = extname(file)
  const etag = `"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`
  const hashed = /[-.][A-Za-z0-9_-]{8,}\.(js|css|woff2?)$/.test(file)
  const headers: OutgoingHttpHeaders = {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': cold ? 'no-store' : hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'timing-allow-origin': '*',
  }
  if (!cold) headers.etag = etag
  if (!cold && req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers)
    res.end()
    return
  }
  headers['content-length'] = stats.size
  res.writeHead(200, headers)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(file).pipe(res)
}

function proxy(req: IncomingMessage, res: ServerResponse, target: Target, url: URL): void {
  const upstream = new URL(target.target ?? '')
  const forward = httpRequest(
    {
      hostname: upstream.hostname,
      port: upstream.port,
      method: req.method,
      path: url.pathname + url.search,
      headers: { ...req.headers, 'x-forwarded-host': req.headers.host ?? '', 'x-forwarded-proto': (req.socket as TLSSocket).encrypted ? 'https' : 'http' },
    },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, { ...upstreamRes.headers, 'timing-allow-origin': '*' })
      upstreamRes.pipe(res)
    },
  )
  forward.on('error', () => send(res, 502, 'text/plain; charset=utf-8', `${target.prefix} is not running at ${target.target}. Start it with pnpm start at the repo root.\n`))
  req.pipe(forward)
}

function send(res: ServerResponse, status: number, type: string, body: string): void {
  if (res.headersSent) {
    res.end()
    return
  }
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(body)
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  send(res, status, 'application/json; charset=utf-8', `${JSON.stringify(body)}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = loadConfig()
  const port = Number(process.env.PORT ?? config.port ?? 8080)
  const { server, handler } = createEdgeServer({ config })
  const tls = loadTls()
  if (tls) {
    // 443 makes the URLs look exactly like production. If it's taken (or not
    // allowed), 8443. HTTPS_PORT picks one.
    const ports = process.env.HTTPS_PORT ? [Number(process.env.HTTPS_PORT)] : [443, 8443]
    const listenTls = (rest: number[]): void => {
      const [httpsPort, ...next] = rest
      if (httpsPort === undefined) return console.log('[edge] HTTPS not started: no free port (set HTTPS_PORT)')
      const secure = createHttpsServer(tls, handler)
      secure.once('error', (error: NodeJS.ErrnoException) => {
        if (error.code !== 'EACCES' && error.code !== 'EADDRINUSE') throw error
        console.log(`[edge] HTTPS port ${httpsPort} unavailable (${error.code})`)
        listenTls(next)
      })
      secure.listen(httpsPort, () => {
        const suffix = httpsPort === 443 ? '' : `:${httpsPort}`
        console.log(`[edge] listening on https://localhost${suffix} (production host names: https://checkout.prerender-pay.pl${suffix}/vue-ssg/deposit?locale=en-GB)`)
      })
    }
    listenTls(ports)
  }
  server.listen(port, () => {
    console.log(`[edge] listening on http://localhost:${port}`)
    for (const t of config.targets) {
      const where = t.type === 'proxy' ? t.target : t.root && existsSync(t.root) ? t.root : `${t.root} (not built yet)`
      console.log(`[edge]   /${t.prefix} → ${t.type} ${where}`)
    }
    if (!config.targets.length) console.log('[edge]   no targets configured: serving the mock API only')
  })
}
