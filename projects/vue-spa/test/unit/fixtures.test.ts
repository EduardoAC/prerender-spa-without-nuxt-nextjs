import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import markets from '../../src/contract/markets.json'

const dir = new URL('../../fixtures/', import.meta.url)
const json = (path: string) => JSON.parse(readFileSync(new URL(path, dir), 'utf8'))

test('every locale has the same translation keys', () => {
  const keys = (obj: object, prefix = ''): string[] =>
    Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
  const translations = new URL('../../src/translations/', import.meta.url)
  const read = (file: string) => JSON.parse(readFileSync(new URL(file, translations), 'utf8'))
  const reference = keys(read('en-GR.json')).sort()
  for (const file of readdirSync(translations)) expect(keys(read(file)).sort(), file).toEqual(reference)
})

test('every market × journey has eligibility for exactly its configured methods', () => {
  for (const [market, config] of Object.entries(markets.markets)) {
    for (const journey of markets.journeys as Array<'deposit' | 'withdrawal'>) {
      expect(json(`eligibility/${market}-${journey}.json`).methods.map((m: { id: string }) => m.id)).toEqual(config.methods[journey])
    }
  }
})
