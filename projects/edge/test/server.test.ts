import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { IncomingHttpHeaders, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createEdgeServer } from '../src/server.ts'
import type { EdgeConfig } from '../src/server.ts'

const fixtures = fileURLToPath(new URL('../fixtures', import.meta.url))
const dist = mkdtempSync(join(tmpdir(), 'edge-test-'))
const write = (path: string, body: string): void => {
  mkdirSync(join(dist, path, '..'), { recursive: true })
  writeFileSync(join(dist, path), body)
}
write('ssg/index.html', 'SPA alias')
write('ssg/index-v1.2.0.html', 'SPA v1.2.0')
write('ssg/ssg/pl/pl-PL/deposit/index-v1.2.0.html', 'PRERENDERED pl deposit')
write('ssg/ssg/pl/es-ES/deposit/index.html', 'PRERENDERED pl deposit es-ES, current release')
write('ssg/assets/app-abcdef12.js', 'console.log(1)')
write('showcase/index.html', 'SHOWCASE')

let upstream: Server
let edge: ReturnType<typeof createEdgeServer>
let base: string
const portOf = (server: Server): number => (server.address() as AddressInfo).port

before(async () => {
  upstream = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain', 'server-timing': 'render;dur=12' })
    res.end(`SSR ${req.url} host=${req.headers.host}`)
  })
  await new Promise<void>((r) => upstream.listen(0, r))
  const config: EdgeConfig = {
    fixtures,
    rootCheckout: 'vue-ssg',
    targets: [
      { prefix: 'vue-ssg', type: 'static', root: join(dist, 'ssg') },
      { prefix: 'vue-ssr', type: 'proxy', target: `http://127.0.0.1:${portOf(upstream)}` },
      { prefix: 'missing', type: 'static', root: join(dist, 'nope') },
      { prefix: '', type: 'static', root: join(dist, 'showcase') },
    ],
  }
  edge = createEdgeServer({ config, log: () => {} })
  await new Promise<void>((r) => edge.server.listen(0, r))
  base = `http://127.0.0.1:${portOf(edge.server)}`
})

after(() => {
  edge.server.close()
  upstream.close()
})

/** Request with an explicit Host header ({market}.localhost doesn't resolve in Node). */
interface Reply {
  status: number | undefined
  headers: IncomingHttpHeaders
  text: string
  ms: number
}

function get(
  path: string,
  { host = 'localhost:8080', headers = {}, method = 'GET', body }: { host?: string; headers?: Record<string, string>; method?: string; body?: string } = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const req = request(`${base}${path}`, { method, headers: { host, ...headers } }, (res) => {
      let text = ''
      res.on('data', (c: Buffer) => (text += c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, ms: Date.now() - started }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

test('serves the prerendered file for a known combination, without changing the URL', async () => {
  const res = await get('/vue-ssg/v1.2.0/deposit?locale=pl-PL', { host: 'pl.localhost:8080' })
  assert.equal(res.status, 200)
  assert.equal(res.text, 'PRERENDERED pl deposit')
  assert.match(res.headers['content-type'] ?? '', /text\/html/)
})

test('a page path at the root is answered by the root checkout, like production; / stays the showcase', async () => {
  const page = await get('/v1.2.0/deposit?locale=pl-PL', { host: 'checkout.prerender-pay.pl' })
  assert.equal(page.text, 'PRERENDERED pl deposit')
  // A known page the build has no file for: the root checkout's SPA entry.
  assert.equal((await get('/deposit?locale=pt-BR', { host: 'checkout.prerender-pay.pl' })).text, 'SPA alias')
  // Not a checkout page: the showcase, as before.
  assert.equal((await get('/bonus', { host: 'checkout.prerender-pay.pl' })).text, 'SHOWCASE')
  assert.equal((await get('/', { host: 'checkout.prerender-pay.pl' })).text, 'SHOWCASE')
  assert.equal((await get('/index.html')).text, 'SHOWCASE')
})

test('the page path without a version serves the current release', async () => {
  const res = await get('/vue-ssg/deposit?locale=es-ES', { host: 'checkout.prerender-pay.pl' })
  assert.equal(res.status, 200)
  assert.equal(res.text, 'PRERENDERED pl deposit es-ES, current release')
})

test('falls back to the SPA entry for an unknown combination (200, not 404)', async () => {
  const res = await get('/vue-ssg/v1.2.0/deposit?locale=pt-BR', { host: 'pl.localhost:8080' })
  assert.equal(res.status, 200)
  assert.equal(res.text, 'SPA v1.2.0')
})

test('falls back to the SPA alias when a rewritten version does not exist', async () => {
  const res = await get('/vue-ssg/v9.9.9/deposit?locale=pl-PL', { host: 'pl.localhost:8080' })
  assert.equal(res.status, 200)
  assert.equal(res.text, 'SPA alias')
})

test('hashed assets are immutable, HTML revalidates, and the ETag gives a 304', async () => {
  const asset = await get('/vue-ssg/assets/app-abcdef12.js')
  assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable')
  const html = await get('/vue-ssg/index-v1.2.0.html', { host: 'pl.localhost:8080' })
  assert.equal(html.headers['cache-control'], 'no-cache')
  const again = await get('/vue-ssg/index-v1.2.0.html', { host: 'pl.localhost:8080', headers: { 'if-none-match': html.headers.etag ?? '' } })
  assert.equal(again.status, 304)
})

test('serves the mock API from fixtures', async () => {
  const player = JSON.parse((await get('/api/pl/player')).text)
  assert.equal(player.currency, 'PLN')
  const eligibility = JSON.parse((await get('/api/pl/eligibility?journey=withdrawal')).text)
  assert.deepEqual(eligibility.methods.map((m: { id: string }) => m.id), ['bank-transfer'])
  // Translations aren't an API: each app bundles its own.
  assert.equal((await get('/i18n/el-GR.json')).status, 404)
  assert.equal((await get('/api/pl/player')).headers['cache-control'], 'no-store')
  assert.equal((await get('/api/xx/player')).status, 404)
})

test('the network profile cookie adds one round trip per request', async () => {
  const fast = await get('/api/pl/player')
  const slow = await get('/api/pl/player', { headers: { cookie: 'x-prerender-pay-profile=brazil' } })
  assert.ok(slow.ms >= 95, `expected ~100 ms, got ${slow.ms}`)
  assert.ok(fast.ms < 80, `expected no added latency, got ${fast.ms}`)
  const server = await get('/api/pl/player', { headers: { cookie: 'x-prerender-pay-profile=brazil', 'x-prerender-pay-origin': 'server' } })
  assert.ok(server.ms < 60, `server-to-API latency should be smaller, got ${server.ms}`)
})

test('the showcase session sets the profile and cold mode for every host', async () => {
  const set = await get('/__edge/session', { method: 'POST', body: JSON.stringify({ profile: 'europe', cache: 'cold' }) })
  assert.deepEqual(JSON.parse(set.text), { profile: 'europe', cache: 'cold' })
  const res = await get('/vue-ssg/assets/app-abcdef12.js', { host: 'ro.localhost:8080' })
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.ok(res.ms >= 18)
  await get('/__edge/session', { method: 'POST', body: JSON.stringify({ profile: 'none', cache: 'warm' }) })
})

test('proxies SSR prefixes and keeps the host and Server-Timing', async () => {
  const res = await get('/vue-ssr/v1.2.0/deposit?locale=pl-PL', { host: 'pl.localhost:8080' })
  assert.equal(res.text, 'SSR /vue-ssr/v1.2.0/deposit?locale=pl-PL host=pl.localhost:8080')
  assert.equal(res.headers['server-timing'], 'render;dur=12')
})

test('a target that is not built yet answers 404 with a hint instead of crashing', async () => {
  const res = await get('/missing/index.html')
  assert.equal(res.status, 404)
  assert.match(res.text, /not built yet/)
})

test('the root target serves the showcase', async () => {
  assert.equal((await get('/')).text, 'SHOWCASE')
})

test('runs with zero targets and still serves the mock API', async () => {
  const bare = createEdgeServer({ config: { fixtures, targets: [] }, log: () => {} })
  await new Promise<void>((r) => bare.server.listen(0, r))
  const res = await fetch(`http://127.0.0.1:${portOf(bare.server)}/api/gr/player`)
  assert.equal((await res.json()).currency, 'EUR')
  bare.server.close()
})
