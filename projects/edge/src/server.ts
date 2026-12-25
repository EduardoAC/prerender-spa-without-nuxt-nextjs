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
// - Serves the mock API from fixtures/, with the remote flags and config the
//   opt-in start-up scenarios fetch (`?startup=serial|fixed`), each after its
//   server's own wait (src/contract/startup.ts).
// - Adds latency per network profile (none, low-latency, high-latency) and per
//   destination: the CDN edge (static files, SSR assets), the origin (the API
//   and SSR documents), or the SSR server's own calls to the API. Selected by
//   the `x-prerender-pay-profile` cookie or by the session the showcase sets,
//   which can also set its own round trips (the `custom` profile).
// - Can limit the browser's downlink (the session's `downloadKbps`): one link
//   shared by every response, so bytes queue behind each other as they do on a
//   real connection. The showcase's own files aren't limited.
// - Compresses responses as CloudFront does with `compress: true`: brotli (or
//   gzip) for compressible types with a Content-Length of 1,000 bytes to 10 MB,
//   unless the origin already encoded them. The session can turn it off, to see what the bytes cost.
// - Supports a cold mode: `Cache-Control: no-store` everywhere.
// - Logs each request with its variant.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { Readable, Transform } from 'node:stream'
import { createServer, request as httpRequest } from 'node:http'
import type { IncomingMessage, OutgoingHttpHeaders, RequestListener, Server, ServerResponse } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import type { TLSSocket } from 'node:tls'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { brotliCompressSync, constants as zlibConstants, createBrotliCompress, createGzip, gzipSync } from 'node:zlib'
import { SERVER_WAIT_MS } from './contract/startup.ts'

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
  /** A named profile, or `custom` for the round trips in `latency`. */
  profile: ProfileName | 'custom'
  cache: 'warm' | 'cold'
  /** The round trips, in ms, when the profile is `custom`. */
  latency: Record<Destination, number>
  /** The browser's downlink in kilobits per second, shared by every response; null when not limited. */
  downloadKbps: number | null
  /** Compress responses as the CDN does (CloudFront `compress: true`). On unless a session turns it off. */
  compress: boolean
  /** The flags server's own wait, for the start-up scenarios: a slow flags service. Null: the usual SERVER_WAIT_MS.flags. */
  flagsWaitMs: number | null
}

/** The limits a session accepts: anything else is clamped into them. */
export const LIMITS = { latencyMs: 5000, minKbps: 50, maxKbps: 1_000_000, flagsWaitMs: 10_000 }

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

/** The round trips a request pays: a named profile's, or the session's own. */
export const latencyOf = (profile: ProfileName | 'custom', session: Session): Record<Destination, number> => (profile === 'custom' ? session.latency : PROFILES[profile])

const clamp = (value: unknown, min: number, max: number): number | null => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : null)

/**
 * Applies one POST /__edge/session body. Each POST describes the whole network:
 * the downlink is unlimited unless the body sets `downloadKbps`, and responses
 * are compressed unless it sets `compress: false`, so a script
 * that only sets a profile never inherits a limit someone left in the showcase.
 */
export function applySession(session: Session, next: { profile?: unknown; cache?: unknown; latency?: unknown; downloadKbps?: unknown; compress?: unknown; flagsWaitMs?: unknown }): void {
  if (next.profile === 'custom' || isProfile(next.profile as string | undefined)) session.profile = next.profile as Session['profile']
  if (next.cache === 'cold' || next.cache === 'warm') session.cache = next.cache
  if (next.latency && typeof next.latency === 'object') {
    const given = next.latency as Partial<Record<Destination, unknown>>
    for (const destination of ['edge', 'origin', 'server'] as const) {
      const ms = clamp(given[destination], 0, LIMITS.latencyMs)
      if (ms !== null) session.latency[destination] = ms
    }
  }
  session.downloadKbps = clamp(next.downloadKbps, LIMITS.minKbps, LIMITS.maxKbps)
  // Like the downlink, compression is part of the network a POST describes: on unless it says false.
  session.compress = next.compress !== false
  // A slow flags service, too, lasts until the next POST.
  session.flagsWaitMs = clamp(next.flagsWaitMs, 0, LIMITS.flagsWaitMs)
}

/**
 * One downlink shared by every response. Each piece of a body takes its
 * transmission time on the link, after the pieces already queued, so two files
 * downloading at once share the bandwidth.
 */
export function createDownlink(kbps: () => number | null) {
  let freeAt = 0
  const PIECE = 16 * 1024
  return {
    /** The source, paced when the link is limited, piped into the response. */
    pipe(source: Readable, res: ServerResponse): void {
      const limit = kbps()
      if (!limit) {
        source.pipe(res)
        return
      }
      const paced = new Transform({
        transform(chunk: Buffer, _encoding, done) {
          let offset = 0
          const next = () => {
            if (offset >= chunk.length) return done()
            const piece = chunk.subarray(offset, offset + PIECE)
            offset += PIECE
            const now = performance.now()
            // kbps is bits per millisecond.
            freeAt = Math.max(now, freeAt) + (piece.length * 8) / limit
            setTimeout(() => {
              this.push(piece)
              next()
            }, freeAt - now)
          }
          next()
        },
      })
      source.pipe(paced).pipe(res)
    },
  }
}

/**
 * What CloudFront compresses with `compress: true` ("Serving compressed files"
 * in its developer guide): text, JavaScript, JSON, XML and SVG whose
 * Content-Length is 1,000 to 10,000,000 bytes, when the viewer accepts it and
 * the origin didn't set a Content-Encoding. It prefers brotli. A response with
 * no Content-Length (a streamed SSR document) isn't compressed.
 */
export const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml|manifest\+json)|image\/svg\+xml)/
export const MIN_COMPRESS_BYTES = 1000
export const MAX_COMPRESS_BYTES = 10_000_000
const inCompressRange = (bytes: number): boolean => bytes >= MIN_COMPRESS_BYTES && bytes <= MAX_COMPRESS_BYTES
export type Encoding = 'br' | 'gzip'

/** The encoding to answer with, from the request's Accept-Encoding: brotli first, then gzip, never one with q=0. */
export function negotiateEncoding(acceptEncoding: string | string[] | undefined): Encoding | null {
  const accepted = new Set(
    String(acceptEncoding ?? '')
      .split(',')
      .map((part) => part.trim().toLowerCase().split(';'))
      .filter(([, ...params]) => !params.some((param) => /^q=0(\.0+)?$/.test(param.trim())))
      .map(([name]) => name),
  )
  if (accepted.has('br')) return 'br'
  if (accepted.has('gzip')) return 'gzip'
  return null
}

// Brotli at quality 5: as fast as gzip, a little smaller. On-the-fly CDN
// compression doesn't use brotli's slowest, smallest setting.
const BROTLI = { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } }
const compressBuffer = (body: Buffer, encoding: Encoding): Buffer => (encoding === 'br' ? brotliCompressSync(body, BROTLI) : gzipSync(body))
const compressStream = (encoding: Encoding): Transform => (encoding === 'br' ? createBrotliCompress(BROTLI) : createGzip())

/** Static files are compressed once per encoding and kept, as a CDN keeps the compressed object. */
const compressedFiles = new Map<string, Buffer>()
function compressedFile(file: string, mtimeMs: number, encoding: Encoding): Buffer {
  const key = `${file}\0${mtimeMs}\0${encoding}`
  let body = compressedFiles.get(key)
  if (!body) {
    body = compressBuffer(readFileSync(file), encoding)
    compressedFiles.set(key, body)
  }
  return body
}

export function createEdgeServer(
  options: { config?: EdgeConfig; edgeFunction?: EdgeFunction; log?: (line: string) => void; session?: Partial<Session> } = {},
): { server: Server; handler: RequestListener; session: Session } {
  const config = options.config ?? loadConfig()
  const edgeFunction = options.edgeFunction ?? loadEdgeFunction()
  const log = options.log ?? ((line) => console.log(line))
  /** Server-wide defaults. The showcase sets them, because cookies on localhost don't reach {market}.localhost iframes. */
  const session: Session = { profile: 'none', cache: 'warm', latency: { edge: PROFILES['high-latency'].edge, origin: PROFILES['high-latency'].origin, server: PROFILES['high-latency'].server }, downloadKbps: null, compress: true, flagsWaitMs: null, ...(options.session ?? {}) }
  const downlink = createDownlink(() => session.downloadKbps)
  // The showcase itself is the demo's page, not a checkout: its files aren't limited.
  const unlimited = { pipe: (source: Readable, res: ServerResponse) => void source.pipe(res) }

  // Longest prefix first, the root ('') last.
  const targets = [...config.targets].sort((a, b) => b.prefix.length - a.prefix.length)
  const targetFor = (pathname: string): Target | undefined =>
    targets.find((t) => t.prefix === '' || pathname === `/${t.prefix}` || pathname.startsWith(`/${t.prefix}/`))

  const handler: RequestListener = async (req, res) => {
    const started = Date.now()
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    const cookies = parseCookies(req.headers.cookie)
    const fromCookie = cookies['x-prerender-pay-profile']
    const profileName: Session['profile'] = isProfile(fromCookie) ? fromCookie : session.profile
    const profile = latencyOf(profileName, session)
    const compress = cookies['x-prerender-pay-compress'] ? cookies['x-prerender-pay-compress'] !== 'off' : session.compress
    const encoding = compress ? negotiateEncoding(req.headers['accept-encoding']) : null
    const network = `${profileName === 'custom' ? `custom ${profile.edge}/${profile.origin}/${profile.server} ms` : profileName}${session.downloadKbps ? `, ${session.downloadKbps} kbps` : ''}${compress ? '' : ', uncompressed'}${session.flagsWaitMs === null ? '' : `, flags ${session.flagsWaitMs} ms`}`
    const cold = (cookies['x-prerender-pay-cache'] ?? session.cache) === 'cold'
    const fromServer = req.headers['x-prerender-pay-origin'] === 'server'
    let variant = 'edge'
    let rewritten: string | null = null
    const finish = (status: number) =>
      log(`[edge] ${status} ${req.method} ${url.host}${url.pathname}${url.search}${rewritten ? ` → ${rewritten}` : ''}  (${variant}, ${network}${cold ? ', cold' : ''}, ${Date.now() - started} ms)`)
    res.on('finish', () => finish(res.statusCode))

    // The control API is the demo's, not the page's: no added latency.
    if (url.pathname.startsWith('/__edge/')) return handleControl(req, res, url, session)
    if (url.pathname.startsWith('/api/')) {
      variant = 'api'
      // One round trip: to the origin from the browser, or within the region from an SSR server.
      await sleep(profile[fromServer ? 'server' : 'origin'])
      // The flags and config services take their own time to answer, on top of the round trip.
      await sleep(serverWaitOf(url.pathname, session.flagsWaitMs ?? SERVER_WAIT_MS.flags))
      return serveApi(res, url, config.fixtures, fromServer ? unlimited : downlink)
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
    const link = target.prefix === '' ? unlimited : downlink
    if (target.type === 'proxy') return proxy(req, res, target, url, link, encoding)
    return serveStatic(req, res, target, request.uri, cold, link, encoding, () => (rewritten = `${rewritten ?? url.pathname} ⇢ SPA fallback`))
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
          applySession(session, JSON.parse(body || '{}'))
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

type Link = { pipe(source: Readable, res: ServerResponse): void }

const CONFIG_PATH = /^\/api\/([a-z]+)\/config$/

/** The server's own wait before it answers: the flags and config services only. */
export function serverWaitOf(pathname: string, flagsWaitMs: number = SERVER_WAIT_MS.flags): number {
  if (pathname === '/api/flags') return flagsWaitMs
  if (CONFIG_PATH.test(pathname)) return SERVER_WAIT_MS.config
  return 0
}

function serveApi(res: ServerResponse, url: URL, fixtures: string, link: Link): void {
  const player = /^\/api\/([a-z]+)\/player$/.exec(url.pathname)
  const eligibility = /^\/api\/([a-z]+)\/eligibility$/.exec(url.pathname)
  const config = CONFIG_PATH.exec(url.pathname)
  let file: string | null = null
  if (player) file = join(fixtures, 'player', `${player[1]}.json`)
  else if (eligibility) file = join(fixtures, 'eligibility', `${eligibility[1]}-${url.searchParams.get('journey') ?? 'deposit'}.json`)
  else if (config) file = join(fixtures, 'config', `${config[1]}.json`)
  else if (url.pathname === '/api/flags') file = join(fixtures, 'flags.json')
  if (!file || !existsSync(file)) return sendJson(res, 404, { error: 'not found' })
  res.writeHead(200, {
    'content-type': MIME['.json'],
    // Session data is never cached. (Translations aren't an API: each app
    // ships them as part of its build, served with the other hashed assets.)
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'timing-allow-origin': '*',
  })
  link.pipe(createReadStream(file), res)
}

function serveStatic(req: IncomingMessage, res: ServerResponse, target: Target, uri: string, cold: boolean, link: Link, accepted: Encoding | null, onFallback: () => void): void {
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
  const type = MIME[ext] ?? 'application/octet-stream'
  const compressible = COMPRESSIBLE.test(type) && inCompressRange(stats.size)
  const encoding = compressible ? accepted : null
  // One ETag per representation: the compressed bytes aren't the file's bytes.
  const etag = `"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}${encoding ? `-${encoding}` : ''}"`
  const hashed = /[-.][A-Za-z0-9_-]{8,}\.(js|css|woff2?)$/.test(file)
  const headers: OutgoingHttpHeaders = {
    'content-type': type,
    'cache-control': cold ? 'no-store' : hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'timing-allow-origin': '*',
  }
  if (compressible) headers.vary = 'accept-encoding'
  if (encoding) headers['content-encoding'] = encoding
  if (!cold) headers.etag = etag
  if (!cold && req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers)
    res.end()
    return
  }
  const body = encoding ? compressedFile(file, stats.mtimeMs, encoding) : null
  headers['content-length'] = body ? body.length : stats.size
  res.writeHead(200, headers)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  link.pipe(body ? Readable.from([body]) : createReadStream(file), res)
}

/** Whether to compress a proxied response, as CloudFront would: compressible, not encoded already, with a Content-Length in range. */
export function shouldCompressUpstream(headers: IncomingMessage['headers'], method: string | undefined, status: number): boolean {
  if (method === 'HEAD' || status === 204 || status === 304) return false
  if (headers['content-encoding']) return false
  if (!COMPRESSIBLE.test(String(headers['content-type'] ?? ''))) return false
  const length = Number(headers['content-length'])
  return Number.isInteger(length) && inCompressRange(length)
}

const withoutAcceptEncoding = (headers: IncomingMessage['headers'], drop: boolean): IncomingMessage['headers'] => {
  if (!drop) return headers
  const { 'accept-encoding': _dropped, ...rest } = headers
  return rest
}

function proxy(req: IncomingMessage, res: ServerResponse, target: Target, url: URL, link: Link, encoding: Encoding | null): void {
  const upstream = new URL(target.target ?? '')
  const forward = httpRequest(
    {
      hostname: upstream.hostname,
      port: upstream.port,
      method: req.method,
      path: url.pathname + url.search,
      // With compression off, the origin isn't asked to compress either, so "off" means uncompressed everywhere.
      headers: { ...withoutAcceptEncoding(req.headers, encoding === null), 'x-forwarded-host': req.headers.host ?? '', 'x-forwarded-proto': (req.socket as TLSSocket).encrypted ? 'https' : 'http' },
    },
    (upstreamRes) => {
      const status = upstreamRes.statusCode ?? 502
      // A server that compresses keeps its own encoding; an uncompressed reply with a length is compressed here, as the CDN would.
      if (encoding && shouldCompressUpstream(upstreamRes.headers, req.method, status)) {
        const { 'content-length': _length, ...headers } = upstreamRes.headers
        res.writeHead(status, { ...headers, 'content-encoding': encoding, vary: 'accept-encoding', 'timing-allow-origin': '*' })
        link.pipe(upstreamRes.pipe(compressStream(encoding)), res)
        return
      }
      res.writeHead(status, { ...upstreamRes.headers, 'timing-allow-origin': '*' })
      link.pipe(upstreamRes, res)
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
