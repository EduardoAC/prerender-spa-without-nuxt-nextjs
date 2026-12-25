// Every key a component passes to t() exists in the translation files.
// vue-i18n's types accept any string as a key (the message schema in
// src/i18n.ts gives completion, not errors), so this test is what fails on a
// typo. A key built from a template literal (`title.${journey}`) is checked
// for every value its prefix has in the files.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'

type Tree = { [key: string]: string | Tree }
const leaves = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [`${prefix}${key}`] : leaves(value, `${prefix}${key}.`)))
// Read as raw JSON: imported, the file would arrive precompiled by @intlify/unplugin-vue-i18n.
const reference: Tree = JSON.parse(readFileSync(new URL('../../src/translations/en-GR.json', import.meta.url), 'utf8'))
const keys = new Set(leaves(reference))
const prefixes = new Set([...keys].map((key) => key.slice(0, key.lastIndexOf('.') + 1)).filter(Boolean))

const src = new URL('../../src/', import.meta.url)
const files = (readdirSync(src, { recursive: true }) as string[]).filter((file) => /\.(vue|ts)$/.test(file))
const calls = files.flatMap((file) => {
  const text = readFileSync(new URL(file, src), 'utf8')
  return [...text.matchAll(/\bt\(\s*(['`])([^'`]+)\1/g)].map(([, quote, key]) => ({ file, key: key!, dynamic: quote === '`' && key!.includes('${') }))
})

describe('translation keys used in components', () => {
  test('the scan finds the components’ calls', () => {
    expect(calls.length).toBeGreaterThan(10)
  })

  test.each(calls.filter((call) => !call.dynamic))('$file: $key', ({ key }) => {
    expect(keys.has(key), `"${key}" isn't in src/translations`).toBe(true)
  })

  test.each(calls.filter((call) => call.dynamic))('$file: $key (dynamic)', ({ key }) => {
    const prefix = key.slice(0, key.indexOf('${'))
    expect(prefix.endsWith('.') && prefixes.has(prefix), `no keys under "${prefix}" in src/translations`).toBe(true)
  })
})
