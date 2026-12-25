#!/usr/bin/env node
// `pnpm run pages:preview`: serve _site/ (pnpm run pages:build) the way GitHub
// Pages does, to check the static demo before it's deployed.
//
//   node scripts/preview-pages.ts                    http://127.0.0.1:4180/{repo}/
//   node scripts/preview-pages.ts --base / --port 4181
//
// Like Pages, it rewrites nothing and runs no code: a path is a file, or a
// folder with an index.html (a folder without its trailing slash gets a 301),
// or a 404. The query string is ignored. Text is gzipped, and everything
// carries Pages' ten-minute Cache-Control. What it can't copy is the CDN in
// front of Pages, so the timings here are your machine's, not the network's.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGzip } from 'node:zlib'

const root = join(fileURLToPath(new URL('..', import.meta.url)), '_site')
const links: { project: { repo: { url: string } } } = JSON.parse(readFileSync(new URL('../contract/links.json', import.meta.url), 'utf8'))

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

const repoName = new URL(links.project.repo.url).pathname.split('/').filter(Boolean).at(-1)!
const base = `/${(argument('--base') ?? process.env.SITE_BASE ?? `/${repoName}/`).replace(/^\/+|\/+$/g, '')}/`.replace('//', '/')
const port = Number(argument('--port') ?? process.env.PORT ?? 4180)

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.map'])

if (!existsSync(join(root, 'index.html'))) {
  console.error('✗ No _site/index.html. Run pnpm run pages:build first.')
  process.exit(1)
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://preview')
  const started = Date.now()
  const send = (status: number, headers: Record<string, string>, file?: string) => {
    const type = file ? (TYPES[extname(file)] ?? 'application/octet-stream') : 'text/plain; charset=utf-8'
    const gzip = file && COMPRESSIBLE.has(extname(file)) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))
    res.writeHead(status, { 'content-type': type, 'cache-control': 'max-age=600', ...(gzip ? { 'content-encoding': 'gzip', vary: 'Accept-Encoding' } : {}), ...headers })
    if (!file || req.method === 'HEAD') res.end(file ? undefined : `${status}\n`)
    else if (gzip) createReadStream(file).pipe(createGzip()).pipe(res)
    else createReadStream(file).pipe(res)
    console.log(`${status} ${url.pathname} ${Date.now() - started} ms`)
  }
  const notFound = () => (existsSync(join(root, '404.html')) ? send(404, {}, join(root, '404.html')) : send(404, {}))

  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { allow: 'GET, HEAD' })
  if (url.pathname === '/' && base !== '/') return send(302, { location: base })
  if (!url.pathname.startsWith(base) && `${url.pathname}/` !== base) return notFound()

  let pathname: string
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return send(400, {})
  }
  const file = normalize(join(root, pathname.slice(base.length - 1)))
  if (!file.startsWith(root)) return notFound()
  if (!existsSync(file)) return notFound()
  if (statSync(file).isDirectory()) {
    if (!url.pathname.endsWith('/')) return send(301, { location: `${url.pathname}/${url.search}` })
    const index = join(file, 'index.html')
    return existsSync(index) ? send(200, {}, index) : notFound()
  }
  return send(200, {}, file)
}).listen(port, '127.0.0.1', () => console.log(`GitHub Pages preview of _site/ on http://127.0.0.1:${port}${base}`))
