import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { certificateNames, missingHostsLines, productionHosts } from '../scripts/setup-local-domains.ts'

const markets = JSON.parse(readFileSync(new URL('../fixtures/markets.json', import.meta.url), 'utf8')) as { tldToMarket: Record<string, string> }

test('one production host per market TLD', () => {
  assert.deepEqual(productionHosts(markets), ['checkout.prerender-pay.pl', 'checkout.prerender-pay.ro', 'checkout.prerender-pay.gr', 'checkout.prerender-pay.com.br'])
})

test('the certificate covers the production hosts, localhost and every {market}.localhost', () => {
  const names = certificateNames(markets)
  for (const name of ['checkout.prerender-pay.com.br', 'localhost', 'pl.localhost', 'br.localhost', '127.0.0.1']) assert.ok(names.includes(name), name)
})

test('only the hosts not already mapped to the loopback address are reported', () => {
  const hosts = productionHosts(markets)
  const file = ['127.0.0.1 localhost', '127.0.0.1   checkout.prerender-pay.pl checkout.prerender-pay.ro', '# 127.0.0.1 checkout.prerender-pay.gr', '10.0.0.1 checkout.prerender-pay.com.br'].join('\n')
  assert.deepEqual(missingHostsLines(file, hosts), ['127.0.0.1 checkout.prerender-pay.gr', '127.0.0.1 checkout.prerender-pay.com.br'])
  assert.deepEqual(missingHostsLines(`${file}\n::1 checkout.prerender-pay.gr\n127.0.0.1 CHECKOUT.PRERENDER-PAY.COM.BR`, hosts), [])
})
