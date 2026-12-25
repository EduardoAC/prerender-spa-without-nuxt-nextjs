// The prerendered output, read as files: what a browser gets before any JS runs.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import markets from '../../src/spa/contract/markets.json'
import { allPageModels, canonicalPath, type MarketsConfig } from '../../src/spa/contract/page-model'
import { messages, readJson } from '../fixtures'

const dist = new URL('../../dist/', import.meta.url)
if (!existsSync(new URL('build-report.json', dist))) throw new Error('dist/ is missing: run `npm run build` first.')
const MARKETS = markets as MarketsConfig
const version = readJson<{ version: string }>('package.json').version
const read = (path: string) => readFileSync(new URL(path, dist), 'utf8')
/** The rendered markup only, without the serialised state. */
const appHtml = (html: string) => html.slice(html.indexOf('<div id="app"'), html.indexOf('<script>window.__INITIAL_STATE__'))
/** Text nodes and the aria-label of the player placeholder, entities decoded: what a reader gets. */
const visibleText = (markup: string) =>
  markup
    .replace(/aria-label="([^"]*)"/g, '>$1<')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
type Tree = { [key: string]: string | Tree }
const keysOf = (tree: Tree, prefix = ''): string[] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [`${prefix}${key}`] : keysOf(value, `${prefix}${key}.`)))
const state = (html: string) => JSON.parse(JSON.parse(html.match(/window\.__INITIAL_STATE__=(".*?")<\/script>/)![1]!)).pinia

describe.each(allPageModels(MARKETS))('$market/$locale/$journey', (page) => {
  const html = read(`${canonicalPath(page)}index-v${version}.html`)
  const t = messages(page.locale)
  const defaultMethod = MARKETS.markets[page.market]!.methods[page.journey][0]

  test('the versioned file and its alias are the same page', () => {
    expect(read(`${canonicalPath(page)}index.html`)).toBe(html)
  })

  test('nothing in the prerendered form works before Ready: it sits in a disabled, busy fieldset', () => {
    const app = appHtml(html)
    const open = app.match(/<fieldset[^>]*data-testid="checkout-fieldset"[^>]*>/)?.[0] ?? ''
    expect(open).toMatch(/\sdisabled(=""|\s|>)/)
    expect(open).toContain('aria-busy="true"')
    // The whole checkout is inside it, so a click, a key or a submit does nothing until the live render.
    const start = app.indexOf(open)
    expect(app.indexOf('data-testid="checkout"')).toBeGreaterThan(start)
    expect(app.lastIndexOf('</fieldset>')).toBeGreaterThan(app.lastIndexOf(`data-testid="form-${defaultMethod}"`))
  })

  test('the form is in the HTML before JS runs', () => {
    const app = appHtml(html)
    expect(html).toContain(`<html lang="${page.locale}">`)
    expect(app).toContain('data-testid="checkout"')
    expect(app).toContain(t.title[page.journey])
    expect(app).toContain(`data-testid="form-${defaultMethod}"`)
    expect(app).toContain(t.amount.label.replace('{currency}', MARKETS.markets[page.market]!.currency))
    expect(app).not.toContain('data-testid="skeleton"')
    expect(app).toContain('data-testid="player-card" data-state="placeholder"')
  })

  test('vue-i18n rendered every visible string in the locale before JS runs, and no raw key', () => {
    const text = visibleText(appHtml(html))
    const methods = MARKETS.markets[page.market]!.methods[page.journey]
    const expected = [
      t.brand,
      t.market[page.market],
      t.title[page.journey],
      t.player.placeholder,
      t.methods.label,
      ...methods.flatMap((method) => [t.methods[method], t.hints[method]]),
      t.amount.label,
      t.amount.helper.split('{min}')[0],
      t.submit[page.journey],
      ...(page.journey === 'withdrawal' ? [t.bankAccount.title, t.bankAccount.checking] : []),
    ]
    for (const string of expected) expect(text).toContain(string)
    expect(keysOf(t).filter((key) => text.includes(key))).toEqual([])
    expect(text).not.toMatch(/\{\w+\}/)
  })

  test('assets come from the prerender prefix', () => {
    expect(html).toMatch(/src="\/vue-ssg\/ssg\/assets\/app-[\w-]+\.js"/)
    expect(html).not.toContain('/vue-ssg/assets/')
  })

  test('the serialised state holds stand-ins only, and no channel', () => {
    const pinia = state(html)
    expect(pinia.session).toMatchObject({ player: null, source: 'stand-in' })
    expect(pinia.configuration.settings).toEqual({ theme: 'light' })
    expect(pinia.foundations.context.page).toMatchObject({ market: page.market, locale: page.locale, journey: page.journey })
    // The text is already in the markup: the translations aren't carried a second time in the state.
    expect(Object.keys(pinia.foundations).sort()).toEqual(['context', 'source'])
    expect(pinia.foundations.source).toBe('stand-in')
  })

  test.runIf(page.journey === 'withdrawal')('default states: no "no saved bank account" copy for every customer', () => {
    const app = appHtml(html)
    expect(app).not.toContain(t.bankAccount.empty)
    expect(app).not.toContain(t.bankAccount.emptyHint)
    expect(app).toContain(t.bankAccount.checking)
    expect(app).toContain('data-testid="bank-account" data-state="unknown"')
  })
})

describe('the rest of dist/', () => {
  test('the SPA entry is the fallback: the unchanged SPA, an empty #app', () => {
    for (const file of ['index.html', `index-v${version}.html`]) {
      const html = read(file)
      expect(html).toContain('<div id="app"></div>')
      expect(html).toMatch(/src="\/vue-ssg\/assets\/spa-[\w-]+\.js"/)
    }
  })

  test('no unrendered template or build manifest is left to serve', () => {
    expect(existsSync(new URL('ssg/index.html', dist))).toBe(false)
    expect(existsSync(new URL('ssg/.vite', dist))).toBe(false)
  })

  test('the build report counts pages and reports both entries\' JS', () => {
    const report = readJson('dist/build-report.json')
    expect(report).toMatchObject({ variant: 'vue-ssg', version, strategy: 'ssg', pages: 26 })
    expect(report.buildMs).toBeGreaterThan(0)
    expect(report.jsBytes.spa).toBeGreaterThan(0)
    expect(report.jsBytes.ssg).toBeGreaterThan(0)
  })

  test('eager imports: the prerender build has no lazy method chunks, the SPA has one per method', () => {
    const js = (dir: string) => readdirSync(new URL(dir, dist)).filter((file) => file.endsWith('.js'))
    expect(js('ssg/assets').filter((file) => /Form-/.test(file))).toEqual([])
    expect(js('assets').filter((file) => /^(InstantTransfer|Card|EWallet|BankTransfer)Form-/.test(file))).toHaveLength(4)
  })
})
