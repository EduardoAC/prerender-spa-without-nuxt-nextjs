import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import type { IncomingHttpHeaders, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { SERVER_WAIT_MS } from '../src/contract/startup.ts'
import { applySession, createEdgeServer, destinationOf, LIMITS, serverWaitOf, type Session } from '../src/server.ts'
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
// 32 KB: 1.28 s on a 200 kbps downlink.
write('ssg/assets/big-abcdef12.js', 'x'.repeat(32 * 1024))
write('showcase/assets/big-abcdef12.js', 'x'.repeat(32 * 1024))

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
      { prefix: 'vue-ssr', type: 'proxy', target: `http://127.0.0.1:${portOf(upstream)}`, edgeCached: ['_nuxt/'] },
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

test('the start-up scenarios\' flags and config: one origin round trip plus each server\'s own wait', async () => {
  const flags = await get('/api/flags')
  assert.equal(JSON.parse(flags.text)['method.card'], true)
  assert.equal(flags.headers['cache-control'], 'no-store')
  assert.ok(flags.ms >= SERVER_WAIT_MS.flags - 5, `flags: expected the ${SERVER_WAIT_MS.flags} ms server wait, got ${flags.ms}`)
  const config = await get('/api/pl/config', { headers: { cookie: 'x-prerender-pay-profile=high-latency' } })
  assert.equal(JSON.parse(config.text).market, 'pl')
  assert.ok(config.ms >= 100 + SERVER_WAIT_MS.config - 5, `config at high latency: expected ~${100 + SERVER_WAIT_MS.config} ms, got ${config.ms}`)
  assert.equal((await get('/api/xx/config')).status, 404)
  assert.equal(serverWaitOf('/api/pl/player'), 0)
})

test('the network profile adds one round trip per request, by destination: CDN edge, origin or in-region', async () => {
  const high = { cookie: 'x-prerender-pay-profile=high-latency' }
  const fast = await get('/api/pl/player')
  assert.ok(fast.ms < 80, `expected no added latency, got ${fast.ms}`)
  // The API is at the origin: far from the browser…
  const api = await get('/api/pl/player', { headers: high })
  assert.ok(api.ms >= 95, `API from the browser: expected ~100 ms, got ${api.ms}`)
  // …and close to the SSR server, in the same region.
  const server = await get('/api/pl/player', { headers: { ...high, 'x-prerender-pay-origin': 'server' } })
  assert.ok(server.ms < 60, `API from an SSR server: expected ~5 ms, got ${server.ms}`)
  // Static files come from the CDN edge, near the browser.
  const page = await get('/vue-ssg/v1.2.0/deposit?locale=pl-PL', { host: 'pl.localhost:8080', headers: high })
  assert.ok(page.ms >= 18 && page.ms < 80, `static page from the edge: expected ~20 ms, got ${page.ms}`)
  // An SSR document comes from the origin; its hashed assets from the edge.
  const document = await get('/vue-ssr/v1.2.0/deposit?locale=pl-PL', { host: 'pl.localhost:8080', headers: high })
  assert.ok(document.ms >= 95, `SSR document from the origin: expected ~100 ms, got ${document.ms}`)
  const asset = await get('/vue-ssr/_nuxt/entry.js', { headers: high })
  assert.ok(asset.ms >= 18 && asset.ms < 80, `SSR asset from the edge: expected ~20 ms, got ${asset.ms}`)
})

test('destinationOf sends static targets and cached SSR paths to the edge, the rest to the origin', () => {
  const ssr = { prefix: 'react-ssr', type: 'proxy' as const, target: 'http://127.0.0.1:3002', edgeCached: ['_next/static/'] }
  assert.equal(destinationOf({ prefix: 'vue-ssg', type: 'static' }, '/vue-ssg/ssg/pl/pl-PL/deposit/index.html'), 'edge')
  assert.equal(destinationOf(ssr, '/react-ssr/_next/static/chunks/app.js'), 'edge')
  assert.equal(destinationOf(ssr, '/react-ssr/v1.2.0/deposit'), 'origin')
  assert.equal(destinationOf({ ...ssr, edgeCached: undefined }, '/react-ssr/_next/static/chunks/app.js'), 'origin')
})

test('the showcase session sets the profile and cold mode for every host', async () => {
  const set = await get('/__edge/session', { method: 'POST', body: JSON.stringify({ profile: 'low-latency', cache: 'cold' }) })
  assert.deepEqual(JSON.parse(set.text), { profile: 'low-latency', cache: 'cold', latency: { edge: 20, origin: 100, server: 5 }, downloadKbps: null })
  const res = await get('/vue-ssg/assets/app-abcdef12.js', { host: 'ro.localhost:8080' })
  assert.equal(res.headers['cache-control'], 'no-store')
  // The session's profile applies without a cookie: ~10 ms to the edge for a static file.
  assert.ok(res.ms >= 9, `expected the low-latency edge round trip, got ${res.ms}`)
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

test('a custom profile uses the session’s own round trips per destination', async () => {
  await get('/__edge/session', { method: 'POST', body: JSON.stringify({ profile: 'custom', latency: { edge: 0, origin: 150, server: 0 } }) })
  const api = await get('/api/pl/player')
  assert.ok(api.ms >= 145, `API at a custom 150 ms origin, got ${api.ms}`)
  const page = await get('/vue-ssg/v1.2.0/deposit?locale=pl-PL', { host: 'pl.localhost:8080' })
  assert.ok(page.ms < 60, `static page at a custom 0 ms edge, got ${page.ms}`)
  await get('/__edge/session', { method: 'POST', body: JSON.stringify({ profile: 'none', cache: 'warm' }) })
})

test('the downlink paces a checkout’s bytes, shares the link, and leaves the showcase alone', async () => {
  await get('/__edge/session', { method: 'POST', body: JSON.stringify({ profile: 'none', downloadKbps: 200 }) })
  const one = await get('/vue-ssg/assets/big-abcdef12.js')
  assert.equal(one.text.length, 32 * 1024)
  assert.ok(one.ms >= 1200 && one.ms < 2500, `32 KB at 200 kbps: expected ~1.3 s, got ${one.ms}`)
  // Two at once share the link: the pair takes about twice as long as one.
  const started = Date.now()
  await Promise.all([get('/vue-ssg/assets/big-abcdef12.js'), get('/vue-ssg/assets/big-abcdef12.js')])
  const both = Date.now() - started
  assert.ok(both >= 2500, `two 32 KB files on one 200 kbps link: expected ~2.6 s, got ${both}`)
  // The showcase isn't a checkout: its own files aren't limited.
  const showcase = await get('/assets/big-abcdef12.js')
  assert.ok(showcase.ms < 300, `the showcase's own file, got ${showcase.ms}`)
  // A session POST without downloadKbps lifts the limit, so a script never inherits one.
  await get('/__edge/session', { method: 'POST', body: JSON.stringify({ profile: 'none', cache: 'warm' }) })
  const free = await get('/vue-ssg/assets/big-abcdef12.js')
  assert.ok(free.ms < 300, `after the reset, got ${free.ms}`)
})

test('applySession clamps what it accepts and ignores what it does not know', () => {
  const session: Session = { profile: 'none', cache: 'warm', latency: { edge: 20, origin: 100, server: 5 }, downloadKbps: null }
  applySession(session, { profile: 'far', cache: 'lukewarm', latency: { edge: -5, origin: 99_999, server: 'x' }, downloadKbps: 1 })
  assert.deepEqual(session, { profile: 'none', cache: 'warm', latency: { edge: 0, origin: LIMITS.latencyMs, server: 5 }, downloadKbps: LIMITS.minKbps })
  applySession(session, { profile: 'custom', downloadKbps: 1600.4 })
  assert.equal(session.profile, 'custom')
  assert.equal(session.downloadKbps, 1600)
})
