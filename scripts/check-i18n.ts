#!/usr/bin/env node
// Translation file consistency check. The same JSON files feed vue-i18n (the
// Vue variants) and i18next (the React variants), so they must mean the same
// thing to both libraries. Fails when:
//
//  - the locale files don't match the locales in markets.json;
//  - a locale has a key the others don't (missing or extra keys);
//  - a value is empty, or isn't a string;
//  - a key's {placeholders} differ between locales;
//  - a value uses syntax that only vue-i18n reads: `@` starts a linked
//    message and `|` separates plural forms, so the same text would render
//    differently in Vue and React. Braces are only for {name} placeholders;
//  - a key contains `.` or `:`, which both libraries read as separators.
//
// Usage: node scripts/check-i18n.ts [dir]   (default: contract/fixtures/i18n)
import { readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = process.argv[2] ? resolve(process.argv[2]) : join(root, 'contract/fixtures/i18n')
const markets = JSON.parse(readFileSync(join(root, 'contract/fixtures/markets.json'), 'utf8')) as {
  markets: Record<string, { locales: string[] }>
}

const PLACEHOLDER = /\{(\w+)\}/g
const errors: string[] = []

/** Flattens nested messages to `a.b.c` keys. Records non-string leaves and bad keys as errors. */
function flatten(locale: string, node: unknown, prefix = '', out = new Map<string, string>()): Map<string, string> {
  if (typeof node !== 'object' || node === null || Array.isArray(node)) {
    errors.push(`${locale}: ${prefix || '(root)'} must be an object of strings`)
    return out
  }
  for (const [key, value] of Object.entries(node)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (/[.:]/.test(key)) errors.push(`${locale}: key "${path}" contains "." or ":", which i18next and vue-i18n read as separators`)
    if (typeof value === 'string') out.set(path, value)
    else if (typeof value === 'object' && value !== null && !Array.isArray(value)) flatten(locale, value, path, out)
    else errors.push(`${locale}: ${path} must be a string or an object, not ${Array.isArray(value) ? 'an array' : typeof value}`)
  }
  return out
}

function placeholders(value: string): string {
  return [...value.matchAll(PLACEHOLDER)].map((match) => match[1]).sort().join(',')
}

const expected = Object.values(markets.markets).flatMap((market) => market.locales).sort()
const files = readdirSync(dir).filter((name) => name.endsWith('.json')).sort()
const found = files.map((name) => basename(name, '.json'))
for (const locale of expected) if (!found.includes(locale)) errors.push(`${locale}: no ${locale}.json (the locale is in markets.json)`)
for (const locale of found) if (!expected.includes(locale)) errors.push(`${locale}: ${locale}.json has no market in markets.json`)

const byLocale = new Map<string, Map<string, string>>()
for (const name of files) {
  const locale = basename(name, '.json')
  try {
    byLocale.set(locale, flatten(locale, JSON.parse(readFileSync(join(dir, name), 'utf8'))))
  } catch (error) {
    errors.push(`${locale}: not valid JSON (${error instanceof Error ? error.message : String(error)})`)
  }
}

const allKeys = [...new Set([...byLocale.values()].flatMap((messages) => [...messages.keys()]))].sort()
for (const key of allKeys) {
  const has = [...byLocale].filter(([, messages]) => messages.has(key)).map(([locale]) => locale)
  const lacks = [...byLocale.keys()].filter((locale) => !has.includes(locale))
  if (lacks.length) errors.push(`${key}: missing from ${lacks.join(', ')} (present in ${has.join(', ')})`)

  const shapes = new Map<string, string[]>()
  for (const locale of has) {
    const value = byLocale.get(locale)!.get(key)!
    if (!value.trim()) errors.push(`${locale}: ${key} is empty`)
    if (value.includes('@')) errors.push(`${locale}: ${key} contains "@", which vue-i18n reads as a linked message`)
    if (value.includes('|')) errors.push(`${locale}: ${key} contains "|", which vue-i18n reads as plural forms`)
    if (/[{}]/.test(value.replace(PLACEHOLDER, ''))) errors.push(`${locale}: ${key} has a brace that isn't a {name} placeholder`)
    const shape = placeholders(value)
    shapes.set(shape, [...(shapes.get(shape) ?? []), locale])
  }
  if (shapes.size > 1) {
    const detail = [...shapes].map(([shape, locales]) => `{${shape || 'none'}} in ${locales.join(', ')}`).join('; ')
    errors.push(`${key}: placeholders differ between locales: ${detail}`)
  }
}

if (errors.length) {
  console.error(`check-i18n: ${errors.length} problem(s) in ${dir}`)
  for (const error of errors) console.error(`  ✗ ${error}`)
  process.exit(1)
}
console.log(`check-i18n: ${byLocale.size} locales, ${allKeys.length} keys each, consistent`)
