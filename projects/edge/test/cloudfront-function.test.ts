// Loads the CloudFront Function with node:vm, the way CloudFront runs it:
// one script exposing `handler(event)`, no imports.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/cloudfront-function.js', import.meta.url), 'utf8')
const context = vm.createContext({})
vm.runInContext(`${source}\n;globalThis.handler = handler;`, context)

/** Build a viewer-request event from a full URL, then return the rewritten URI. */
function rewrite(href: string): string {
  const url = new URL(href)
  const querystring: Record<string, { value: string }> = {}
  for (const [key, value] of url.searchParams) querystring[key] = { value }
  const event = { request: { method: 'GET', uri: url.pathname, querystring, headers: { host: { value: url.host } } } }
  return context.handler(event).uri
}

test('the production example resolves market, locale and page', () => {
  assert.equal(
    rewrite('https://cashier.domain.pl/index-v1.2.0.html?locale=pl-PL&page=deposit'),
    '/ssg/pl/pl-PL/deposit/index-v1.2.0.html',
  )
})

test('the TLD map covers every production market', () => {
  assert.equal(rewrite('https://cashier.acme-pay.com.br/index-v1.2.0.html?locale=pt-BR&page=withdrawal'), '/ssg/br/pt-BR/withdrawal/index-v1.2.0.html')
  assert.equal(rewrite('https://cashier.acme-pay.ro/index-v1.2.0.html?locale=ro-RO&page=deposit'), '/ssg/ro/ro-RO/deposit/index-v1.2.0.html')
  assert.equal(rewrite('https://cashier.acme-pay.gr/index-v1.2.0.html?locale=en-GR&page=deposit'), '/ssg/gr/en-GR/deposit/index-v1.2.0.html')
})

test('local hosts and project prefixes keep the prefix', () => {
  assert.equal(
    rewrite('http://pl.localhost:8080/vue-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit'),
    '/vue-ssg/ssg/pl/pl-PL/deposit/index-v1.2.0.html',
  )
  assert.equal(
    rewrite('http://gr.localhost:8080/react-ssg/index-v1.2.0.html?locale=el-GR&page=withdrawal'),
    '/react-ssg/ssg/gr/el-GR/withdrawal/index-v1.2.0.html',
  )
})

test('a locale that belongs to another market falls through to the SPA', () => {
  assert.equal(rewrite('https://cashier.domain.pl/index-v1.2.0.html?locale=pt-BR&page=deposit'), '/index-v1.2.0.html')
  assert.equal(rewrite('http://ro.localhost:8080/vue-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit'), '/vue-ssg/index-v1.2.0.html')
})

test('an unknown page falls through to the SPA', () => {
  assert.equal(rewrite('https://cashier.domain.pl/index-v1.2.0.html?locale=pl-PL&page=bonus'), '/index-v1.2.0.html')
  assert.equal(rewrite('https://cashier.domain.pl/index-v1.2.0.html?locale=pl-PL'), '/index-v1.2.0.html')
})

test('a missing version maps to the stable alias under an SSG prefix, and is left alone at the root', () => {
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/index.html?locale=pl-PL&page=deposit'), '/vue-ssg/ssg/pl/pl-PL/deposit/index.html')
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/?locale=pl-PL&page=deposit'), '/vue-ssg/ssg/pl/pl-PL/deposit/index.html')
  assert.equal(rewrite('https://cashier.domain.pl/index.html?locale=pl-PL&page=deposit'), '/index.html')
  assert.equal(rewrite('https://cashier.domain.pl/?locale=pl-PL&page=deposit'), '/')
})

test('uppercase input is normalised', () => {
  assert.equal(
    rewrite('https://CASHIER.DOMAIN.PL/INDEX-V1.2.0.HTML?LOCALE=PL-pl&Page=DEPOSIT'),
    '/ssg/pl/pl-PL/deposit/index-v1.2.0.html',
  )
  assert.equal(rewrite('http://GR.LOCALHOST:8080/vue-ssg/index-v1.2.0.html?locale=EN_gr&page=Withdrawal'), '/vue-ssg/ssg/gr/en-GR/withdrawal/index-v1.2.0.html')
})

test('the ?market= fallback works only when the host gives no market', () => {
  assert.equal(
    rewrite('https://d1234abcd.cloudfront.net/vue-ssg/index-v1.2.0.html?market=ro&locale=ro-RO&page=deposit'),
    '/vue-ssg/ssg/ro/ro-RO/deposit/index-v1.2.0.html',
  )
  // The host wins: pl.localhost with ?market=ro is still Poland.
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/index-v1.2.0.html?market=ro&locale=ro-RO&page=deposit'), '/vue-ssg/index-v1.2.0.html')
  assert.equal(rewrite('https://d1234abcd.cloudfront.net/vue-ssg/index-v1.2.0.html?market=xx&locale=ro-RO&page=deposit'), '/vue-ssg/index-v1.2.0.html')
})

test('only SSG prefixes are rewritten', () => {
  assert.equal(rewrite('http://pl.localhost:8080/vue-spa/index-v1.2.0.html?locale=pl-PL&page=deposit'), '/vue-spa/index-v1.2.0.html')
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssr/index-v1.2.0.html?locale=pl-PL&page=deposit'), '/vue-ssr/index-v1.2.0.html')
})

test('assets are never rewritten', () => {
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/assets/index-abc12345.js?locale=pl-PL&page=deposit'), '/vue-ssg/assets/index-abc12345.js')
  // A translations chunk is a hashed asset like any other.
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/ssg/assets/pl-PL-abc12345.js?locale=pl-PL&page=deposit'), '/vue-ssg/ssg/assets/pl-PL-abc12345.js')
})

test('the mock API maps onto static JSON files, for the S3 deploy', () => {
  assert.equal(rewrite('https://d111.cloudfront.net/api/pl/player'), '/api/pl/player.json')
  assert.equal(rewrite('https://d111.cloudfront.net/api/br/eligibility?journey=withdrawal'), '/api/br/eligibility/withdrawal.json')
  assert.equal(rewrite('https://d111.cloudfront.net/api/br/eligibility'), '/api/br/eligibility/deposit.json')
  // Unknown markets and journeys are left alone (and get a 404 from the origin).
  assert.equal(rewrite('https://d111.cloudfront.net/api/xx/player'), '/api/xx/player')
  assert.equal(rewrite('https://d111.cloudfront.net/api/pl/eligibility?journey=bonus'), '/api/pl/eligibility')
})

test('the host can ask for the SPA entry with entry=spa', () => {
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit&entry=spa'), '/vue-ssg/index-v1.2.0.html')
})

test('the query string is kept for the app', () => {
  const event = { request: { uri: '/index-v1.2.0.html', querystring: { locale: { value: 'pl-PL' }, page: { value: 'deposit' }, channel: { value: 'ios' } }, headers: { host: { value: 'cashier.domain.pl' } } } }
  const request = context.handler(event)
  assert.equal(request.uri, '/ssg/pl/pl-PL/deposit/index-v1.2.0.html')
  assert.deepEqual(Object.keys(request.querystring), ['locale', 'page', 'channel'])
})

test('a request without a host header is left alone', () => {
  assert.equal(context.handler({ request: { uri: '/index-v1.2.0.html', querystring: { locale: { value: 'pl-PL' }, page: { value: 'deposit' } }, headers: {} } }).uri, '/index-v1.2.0.html')
})
