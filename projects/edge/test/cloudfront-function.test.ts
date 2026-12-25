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

test('the production example: the page in the path, the current release', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/deposit?locale=pl-PL'), '/ssg/pl/pl-PL/deposit/index.html')
})

test('a v1.2.0 segment pins the release', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/v1.2.0/deposit?locale=pl-PL'), '/ssg/pl/pl-PL/deposit/index-v1.2.0.html')
})

test('the TLD map covers every production market', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.com.br/withdrawal?locale=pt-BR'), '/ssg/br/pt-BR/withdrawal/index.html')
  assert.equal(rewrite('https://checkout.prerender-pay.ro/deposit?locale=ro-RO'), '/ssg/ro/ro-RO/deposit/index.html')
  assert.equal(rewrite('https://checkout.prerender-pay.gr/deposit?locale=en-GR'), '/ssg/gr/en-GR/deposit/index.html')
})

test('English and Spanish are offered in every market', () => {
  for (const tld of ['pl', 'ro', 'gr', 'com.br']) {
    const market = tld === 'com.br' ? 'br' : tld
    assert.equal(rewrite(`https://checkout.prerender-pay.${tld}/deposit?locale=en-GB`), `/ssg/${market}/en-GB/deposit/index.html`)
    assert.equal(rewrite(`https://checkout.prerender-pay.${tld}/withdrawal?locale=es-ES`), `/ssg/${market}/es-ES/withdrawal/index.html`)
  }
})

test('production names locally (through /etc/hosts) and project prefixes keep the prefix', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/deposit?locale=pl-PL'), '/vue-ssg/ssg/pl/pl-PL/deposit/index.html')
  assert.equal(rewrite('https://checkout.prerender-pay.gr:8443/react-ssg/v1.2.0/withdrawal?locale=el-GR'), '/react-ssg/ssg/gr/el-GR/withdrawal/index-v1.2.0.html')
  // {market}.localhost still works, with no setup.
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/deposit?locale=pl-PL'), '/vue-ssg/ssg/pl/pl-PL/deposit/index.html')
})

test('a combination the build has no page for goes to the SPA entry', () => {
  // A locale from another market, an unknown market, an unknown page.
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/v1.2.0/deposit?locale=pt-BR'), '/vue-ssg/index-v1.2.0.html')
  assert.equal(rewrite('https://checkout.domain.example/vue-ssg/deposit?locale=pl-PL'), '/vue-ssg/index.html')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/react-ssg/bonus?locale=pl-PL'), '/react-ssg/index.html')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/v1.2.0/deposit?locale=xx-XX'), '/index-v1.2.0.html')
  // The prefix alone.
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/'), '/vue-ssg/index.html')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg'), '/vue-ssg/index.html')
})

test('SPA prefixes always go to their entry, keeping the release', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-spa/deposit?locale=pl-PL'), '/vue-spa/index.html')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/react-spa/v1.2.0/withdrawal?locale=en-GB'), '/react-spa/index-v1.2.0.html')
})

test('at the root, only page paths are rewritten', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/'), '/')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/about'), '/about')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/?locale=pl-PL&page=deposit'), '/')
})

test('the old ?page= query is no longer read', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/?locale=pl-PL&page=deposit'), '/vue-ssg/index.html')
})

test('uppercase input is normalised', () => {
  assert.equal(rewrite('https://CHECKOUT.PRERENDER-PAY.PL/V1.2.0/Deposit?LOCALE=PL-pl'), '/ssg/pl/pl-PL/deposit/index-v1.2.0.html')
  assert.equal(rewrite('http://GR.LOCALHOST:8080/vue-ssg/v1.2.0/Withdrawal?locale=EN_gr'), '/vue-ssg/ssg/gr/en-GR/withdrawal/index-v1.2.0.html')
})

test('the ?market= fallback works only when the host gives no market', () => {
  assert.equal(rewrite('https://d1234abcd.cloudfront.net/vue-ssg/deposit?market=ro&locale=ro-RO'), '/vue-ssg/ssg/ro/ro-RO/deposit/index.html')
  assert.equal(rewrite('https://d1234abcd.cloudfront.net/deposit?market=gr&locale=en-GR'), '/ssg/gr/en-GR/deposit/index.html')
  // The host wins: pl has no ro-RO, so it's the SPA entry.
  assert.equal(rewrite('http://pl.localhost:8080/vue-ssg/v1.2.0/deposit?market=ro&locale=ro-RO'), '/vue-ssg/index-v1.2.0.html')
  assert.equal(rewrite('https://d1234abcd.cloudfront.net/vue-ssg/v1.2.0/deposit?market=xx&locale=ro-RO'), '/vue-ssg/index-v1.2.0.html')
})

test('other prefixes (the SSR apps, the showcase) are never rewritten', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssr/v1.2.0/deposit?locale=pl-PL'), '/vue-ssr/v1.2.0/deposit')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/react-ssr/deposit?locale=pl-PL'), '/react-ssr/deposit')
  assert.equal(rewrite('http://localhost:8080/vue-ssr'), '/vue-ssr')
})

test('assets and other files are never rewritten', () => {
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/assets/index-abc12345.js?locale=pl-PL'), '/vue-ssg/assets/index-abc12345.js')
  // A translations chunk is a hashed asset like any other.
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/ssg/assets/pl-PL-abc12345.js'), '/vue-ssg/ssg/assets/pl-PL-abc12345.js')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/build-report.json'), '/vue-ssg/build-report.json')
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/ssg/pl/pl-PL/deposit/index.html'), '/vue-ssg/ssg/pl/pl-PL/deposit/index.html')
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
  assert.equal(rewrite('https://checkout.prerender-pay.pl/vue-ssg/v1.2.0/deposit?locale=pl-PL&entry=spa'), '/vue-ssg/index-v1.2.0.html')
})

test('the query string is kept for the app', () => {
  const event = { request: { uri: '/v1.2.0/deposit', querystring: { locale: { value: 'pl-PL' }, channel: { value: 'ios' } }, headers: { host: { value: 'checkout.prerender-pay.pl' } } } }
  const request = context.handler(event)
  assert.equal(request.uri, '/ssg/pl/pl-PL/deposit/index-v1.2.0.html')
  assert.deepEqual(Object.keys(request.querystring), ['locale', 'channel'])
})

test('a request without a host header gets the SPA entry', () => {
  assert.equal(context.handler({ request: { uri: '/v1.2.0/deposit', querystring: { locale: { value: 'pl-PL' } }, headers: {} } }).uri, '/index-v1.2.0.html')
})
