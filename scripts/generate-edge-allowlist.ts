#!/usr/bin/env node
// Regenerates the allow-list embedded in contract/edge/cloudfront-function.js
// from contract/fixtures/markets.json. CloudFront Functions can't import
// files, so the allow-list is embedded in the code (rather than kept in a
// KeyValueStore): one deploy changes both together. The edge project's tests
// fail if the embedded list drifts from markets.json.
//
//   node scripts/generate-edge-allowlist.ts && node scripts/check-sync.ts --fix
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const file = join(root, 'contract/edge/cloudfront-function.js')
interface MarketsConfig {
  markets: Record<string, { locales: string[] }>
  tldToMarket: Record<string, string>
  productionHostPattern: string
  localHostPattern: string
  journeys: string[]
}

const markets: MarketsConfig = JSON.parse(readFileSync(join(root, 'contract/fixtures/markets.json'), 'utf8'))

export function allowListBlock(config: MarketsConfig): string {
  const q = (s: string): string => (/^[a-z_$][\w$]*$/i.test(s) ? s : `'${s}'`)
  const locales = Object.entries(config.markets)
    .map(([market, c]) => `${q(market)}: [${c.locales.map((l) => `'${l}'`).join(', ')}]`)
    .join(', ')
  const tlds = Object.entries(config.tldToMarket).map(([tld, market]) => `${q(tld)}: '${market}'`).join(', ')
  return [
    '// BEGIN ALLOW-LIST (generated from markets.json by scripts/generate-edge-allowlist.ts)',
    `var MARKET_LOCALES = { ${locales} };`,
    `var TLD_TO_MARKET = { ${tlds} };`,
    `var PRODUCTION_HOST = /${config.productionHostPattern}/;`,
    `var LOCAL_HOST = /${config.localHostPattern}/;`,
    `var JOURNEYS = [${config.journeys.map((j) => `'${j}'`).join(', ')}];`,
    '// END ALLOW-LIST',
  ].join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = readFileSync(file, 'utf8')
  const next = source.replace(/\/\/ BEGIN ALLOW-LIST[\s\S]*?\/\/ END ALLOW-LIST/, allowListBlock(markets))
  writeFileSync(file, next)
  console.log(next === source ? 'Allow-list already up to date.' : 'Allow-list regenerated.')
}
