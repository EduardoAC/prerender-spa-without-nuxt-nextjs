#!/usr/bin/env node
// Text parity across the six variants, through the real edge. Every variant
// × page (all 26 market × locale × journey pages) loads top-level in
// Playwright Chromium. After Ready and the metrics message, it reads the
// checkout's text, `<html lang>` and the translations requests. It fails unless:
//
//  - all six variants show the same text for the same page;
//  - `<html lang>` is the page's locale;
//  - no raw translation key and no unfilled {placeholder} is on the page;
//  - each variant loads translations the way its framework does, for the
//    page's locale only: the SPAs and SSG wrappers one lazy chunk
//    (assets/{locale}-{hash}.js), Nuxt one request to @nuxtjs/i18n's messages
//    route, and Next.js none (the messages come in the RSC payload);
//  - each variant served its own entry (the SSG ones their prerendered page);
//  - nothing is logged as an error or warning.
//
// Run `pnpm start` at the repo root first, then `pnpm run parity`.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { type MarketsFile, pageList, VARIANT_IDS } from './measure-report.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const markets: MarketsFile = JSON.parse(readFileSync(join(here, '../src/contract/markets.json'), 'utf8'))
const edge = new URL(process.argv[2] ?? 'http://localhost:8080')
const VERSION = '1.2.0'
const entryOf = (variant: string) => variant.split('-')[1]

type Tree = { [key: string]: string | Tree }
const keysOf = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [`${prefix}${key}`] : keysOf(value, `${prefix}${key}.`)))
// The same files the variants are built from (synced from the repo's contract/translations).
const messages = async (locale: string): Promise<Tree> => JSON.parse(readFileSync(join(here, `../src/contract/translations/${locale}.json`), 'utf8')) as Tree
/** Each translations request a variant makes: its locale chunk, or Nuxt's messages route. */
const TRANSLATIONS_REQUEST = /\/assets\/([a-z]{2,3}-[A-Z]{2})-[\w-]+\.js$|\/_i18n\/[0-9a-f]+\/([a-z]{2,3}-[A-Z]{2})\/messages\.json$/
const expectedTranslations = (variant: string) => (variant === 'react-ssr' ? 0 : 1)

const health = await fetch(new URL('/__edge/health', edge)).catch(() => null)
if (!health?.ok) {
  console.error(`The edge server isn't answering at ${edge.origin}. Start the demo first: pnpm start (at the repo root).`)
  process.exit(1)
}
await fetch(new URL('/__edge/session', edge), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: 'none', cache: 'cold' }) })

interface Reading {
  entry: string | undefined
  lang: string
  text: string
  translations: string[]
  logs: string[]
}

const browser = await chromium.launch()
const failures: string[] = []
const pages = pageList('all', markets)
for (const page of pages) {
  const keys = keysOf(await messages(page.locale))
  const readings = new Map<string, Reading>()
  for (const variant of VARIANT_IDS) {
    const target = new URL(`/${variant}/v${VERSION}/${page.journey}`, edge)
    target.hostname = `${page.market}.${edge.hostname}`
    target.search = new URLSearchParams({ locale: page.locale, run: `parity-${variant}` }).toString()
    const context = await browser.newContext({ viewport: { width: 412, height: 915 } })
    const tab = await context.newPage()
    const logs: string[] = []
    tab.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') logs.push(`${message.type()}: ${message.text()}`)
    })
    tab.on('pageerror', (error) => logs.push(`pageerror: ${error.message}`))
    try {
      await tab.goto(target.toString(), { waitUntil: 'domcontentloaded' })
      await tab.waitForFunction(() => ((window as unknown as { __prerenderPayMessages?: { type: string }[] }).__prerenderPayMessages ?? []).some((m) => m.type === 'prerender-pay:metrics'), null, { timeout: 30_000 })
      const reading = await tab.evaluate(() => ({
        entry: ((window as unknown as { __prerenderPayMessages?: { type: string; entry?: string }[] }).__prerenderPayMessages ?? []).find((m) => m.type === 'prerender-pay:metrics')?.entry,
        lang: document.documentElement.lang,
        text: (document.querySelector('[data-testid="checkout"]')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
        resources: performance.getEntriesByType('resource').map((entry) => new URL(entry.name).pathname),
      }))
      const { resources, ...rest } = reading
      const translations = resources.flatMap((path) => {
        const match = TRANSLATIONS_REQUEST.exec(path)
        return match ? [match[1] ?? match[2]!] : []
      })
      readings.set(variant, { ...rest, translations, logs })
    } catch (error) {
      failures.push(`${variant} ${page.market}/${page.locale}/${page.journey}: ${(error as Error).message.split('\n')[0]}`)
    } finally {
      await context.close()
    }
  }

  const where = `${page.market}/${page.locale}/${page.journey}`
  const reference = readings.get('vue-spa')
  for (const [variant, reading] of readings) {
    if (reading.entry !== entryOf(variant)) failures.push(`${variant} ${where}: served the ${reading.entry} entry`)
    if (reading.lang !== page.locale) failures.push(`${variant} ${where}: <html lang="${reading.lang}">`)
    if (!reading.text) failures.push(`${variant} ${where}: no checkout text`)
    const raw = keys.filter((key) => reading.text.includes(key))
    if (raw.length) failures.push(`${variant} ${where}: raw keys on the page: ${raw.join(', ')}`)
    if (/\{\w+\}/.test(reading.text)) failures.push(`${variant} ${where}: an unfilled placeholder`)
    const expected = expectedTranslations(variant)
    if (reading.translations.length !== expected) failures.push(`${variant} ${where}: ${reading.translations.length} translations request(s), expected ${expected}`)
    const others = reading.translations.filter((locale) => locale !== page.locale)
    if (others.length) failures.push(`${variant} ${where}: loaded translations for ${others.join(', ')}`)
    for (const log of reading.logs) failures.push(`${variant} ${where}: ${log}`)
    if (reference && reading.text !== reference.text) {
      const at = [...reading.text].findIndex((char, i) => char !== reference.text[i])
      failures.push(`${variant} ${where}: text differs from vue-spa at ${at}: "…${reading.text.slice(Math.max(0, at - 20), at + 40)}…" vs "…${reference.text.slice(Math.max(0, at - 20), at + 40)}…"`)
    }
  }
  const entries = [...readings].map(([variant, reading]) => `${variant}:${reading.entry}`).join(' ')
  console.log(`${where.padEnd(22)} ${readings.size}/6 read  ${reference?.text.length ?? 0} chars  ${entries}`)
}
await browser.close()
await fetch(new URL('/__edge/session', edge), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: 'none', cache: 'warm' }) })

if (failures.length) {
  console.error(`\nparity: ${failures.length} problem(s)`)
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  process.exit(1)
}
console.log(`\nparity: ${pages.length} pages × ${VARIANT_IDS.length} variants, each from its own entry, show the same text, in the right <html lang>, with no raw key.`)
