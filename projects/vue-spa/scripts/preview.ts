#!/usr/bin/env node
// Tiny preview server for the built output: dist/ under the project prefix,
// plus the mock API. Used by `pnpm run preview` and by the browser tests,
// which run against the BUILT files, not the dev server.
//
//   pnpm run preview   → http://localhost:4173/vue-spa/index-v1.2.0.html?locale=pl-PL&page=deposit
//   (use http://pl.localhost:4173/… to get a market from the host)
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { dirname, extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { mockApi } from './mock-api.ts'

type EdgeHandler = (event: { request: { uri: string; querystring: Record<string, { value: string }>; headers: Record<string, { value: string }> } }) => { uri: string }

export interface Preview {
  origin: string
  port: number
  version: string
  prefix: string
  log: { at: number; path: string; host: string | undefined }[]
  close(): Promise<void>
}

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg: { name: string; version: string } = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'))
export const PREFIX = `/${pkg.name.split('/').pop()}`

/** The build's translations chunks: one per locale, named after the file (`assets/pl-PL-{hash}.js`). */
const TRANSLATIONS_CHUNK = /\/assets\/[a-z]{2,3}-[A-Z]{2}-[\w-]+\.js$/

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }

/** If the project carries a copy of the CloudFront Function, run it like the edge does. */
function loadEdgeFunction(): EdgeHandler | null {
  const file = join(projectRoot, 'src/edge/cloudfront-function.js')
  if (!existsSync(file)) return null
  const context = vm.createContext({})
  vm.runInContext(`${readFileSync(file, 'utf8')}\n;globalThis.handler = handler;`, context)
  return context.handler as EdgeHandler
}

export function startPreview({
  port = Number(process.env.PORT ?? 4173),
  latencyMs = Number(process.env.PREVIEW_LATENCY_MS ?? 0),
  quiet = false,
}: { port?: number; latencyMs?: number; quiet?: boolean } = {}): Promise<Preview> {
  const dist = join(projectRoot, 'dist')
  // Test-only control: GET /__translations-delay?ms=N slows the translations chunks from then on.
  let translationsDelay = 0
  const api = mockApi(join(projectRoot, 'fixtures'), { latencyMs })
  const edge = loadEdgeFunction()
  const log: Preview['log'] = []
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
    log.push({ at: performance.now(), path: url.pathname + url.search, host: req.headers.host })
    if (url.pathname === '/__log') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
      return res.end(JSON.stringify(log))
    }
    if (url.pathname === '/__translations-delay') {
      translationsDelay = Number(url.searchParams.get('ms') ?? 0)
      res.writeHead(204, { 'access-control-allow-origin': '*' })
      return res.end()
    }
    api(req, res, () => {
      let uri = url.pathname
      if (edge) {
        const querystring = Object.fromEntries([...url.searchParams].map(([k, v]) => [k, { value: v }]))
        uri = edge({ request: { uri, querystring, headers: { host: { value: req.headers.host ?? '' } } } }).uri
      }
      if (!uri.startsWith(`${PREFIX}/`)) {
        res.writeHead(404)
        return res.end('not found')
      }
      let file = normalize(join(dist, uri.slice(PREFIX.length)))
      if (!file.startsWith(dist)) return res.writeHead(403).end()
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html')
      if (!existsSync(file)) {
        // A document the build doesn't have: the SPA entry is the fallback.
        if (extname(file) && extname(file) !== '.html') return res.writeHead(404).end('not found')
        file = join(dist, 'index.html')
      }
      const send = () => {
        res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
        createReadStream(file).pipe(res)
      }
      if (TRANSLATIONS_CHUNK.test(uri) && translationsDelay) setTimeout(send, translationsDelay)
      else send()
    })
  })
  return new Promise((resolve) => {
    server.listen(port, () => {
      const address = server.address() as AddressInfo
      const origin = `http://localhost:${address.port}`
      if (!quiet) console.log(`Preview: ${origin}${PREFIX}/index-v${pkg.version}.html?locale=pl-PL&page=deposit (market from the host: http://pl.localhost:${address.port}${PREFIX}/…)`)
      resolve({ origin, port: address.port, version: pkg.version, prefix: PREFIX, log, close: () => new Promise((r) => server.close(() => r())) })
    })
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!existsSync(join(projectRoot, 'dist'))) {
    console.error('dist/ is missing: run `pnpm run build` first.')
    process.exit(1)
  }
  startPreview()
}
