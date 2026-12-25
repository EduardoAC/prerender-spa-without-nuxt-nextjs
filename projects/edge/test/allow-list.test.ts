// The allow-list is embedded in the function (CloudFront Functions can't read
// files). It must match markets.json exactly, or a market silently stops
// being prerendered.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/cloudfront-function.js', import.meta.url), 'utf8')
const markets: {
  markets: Record<string, { locales: string[] }>
  tldToMarket: Record<string, string>
  productionHostPattern: string
  localHostPattern: string
  journeys: string[]
} = JSON.parse(readFileSync(new URL('../fixtures/markets.json', import.meta.url), 'utf8'))
const context = vm.createContext({})
vm.runInContext(`${source}\n;globalThis.out = { MARKET_LOCALES, TLD_TO_MARKET, PRODUCTION_HOST: PRODUCTION_HOST.source, LOCAL_HOST: LOCAL_HOST.source, JOURNEYS };`, context)
const embedded = JSON.parse(JSON.stringify(context.out))

test('embedded market locales match markets.json', () => {
  assert.deepEqual(embedded.MARKET_LOCALES, Object.fromEntries(Object.entries(markets.markets).map(([m, c]) => [m, c.locales])))
})

test('embedded host patterns, TLD map and journeys match markets.json', () => {
  assert.deepEqual(embedded.TLD_TO_MARKET, markets.tldToMarket)
  assert.equal(embedded.PRODUCTION_HOST, markets.productionHostPattern)
  assert.equal(embedded.LOCAL_HOST, markets.localHostPattern)
  assert.deepEqual(embedded.JOURNEYS, markets.journeys)
})

test('the function sticks to the CloudFront Functions constraints', () => {
  assert.doesNotMatch(source, /^\s*(import|export)\s/m, 'no ES modules')
  assert.doesNotMatch(source, /\brequire\(/, 'no require')
  assert.match(source, /^function handler\(event\)/m, 'a top-level handler(event)')
  assert.ok(Buffer.byteLength(source) < 10 * 1024, 'under the 10 KB function size limit')
})
