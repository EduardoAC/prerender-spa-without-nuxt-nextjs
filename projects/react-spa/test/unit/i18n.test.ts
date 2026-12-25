import { readdirSync, readFileSync } from 'node:fs'
import type { TOptions } from 'i18next'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { I18nextProvider, useTranslation } from 'react-i18next'
import { describe, expect, test, vi } from 'vitest'
import { createI18nFor, type TranslationKey } from '../../src/services/i18n'
import { createMoneyFormatter } from '../../src/services/money'
import { loadTranslations } from '../../src/startup/translations'

type Tree = { [key: string]: string | Tree }
const dir = new URL('../../src/translations/', import.meta.url)
const locales = readdirSync(dir).map((file) => file.replace(/\.json$/, ''))
const messages = (locale: string): Tree => JSON.parse(readFileSync(new URL(`${locale}.json`, dir), 'utf8'))
// Keys read from the files themselves, so they are translation keys by construction.
const flatten = (tree: Tree, prefix = ''): [TranslationKey, string][] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [[`${prefix}${key}` as TranslationKey, value] as [TranslationKey, string]] : flatten(value, `${prefix}${key}.`)))

function Title() {
  const { t } = useTranslation()
  return createElement('h1', null, t('title.deposit'))
}

describe('loadTranslations', () => {
  test("loads the locale's own file, as plain JSON", async () => {
    expect(await loadTranslations('pl-PL')).toEqual(messages('pl-PL'))
  })

  test('an unknown locale has no translations chunk', async () => {
    await expect(loadTranslations('xx-XX')).rejects.toThrow('No translations for xx-XX')
  })
})

describe('createI18nFor', () => {
  test('two instances with different locales, used alternately, never mix text', () => {
    const pl = createI18nFor('pl-PL', messages('pl-PL'))
    const el = createI18nFor('el-GR', messages('el-GR'))
    const plText = new Map(flatten(messages('pl-PL')))
    const elText = new Map(flatten(messages('el-GR')))
    const fill = (value: string) => value.replace('{min}', 'A').replace('{max}', 'B')
    for (let round = 0; round < 3; round++) {
      for (const key of plText.keys()) {
        expect(pl.t(key, { min: 'A', max: 'B' })).toBe(fill(plText.get(key)!))
        expect(el.t(key, { min: 'A', max: 'B' })).toBe(fill(elText.get(key)!))
      }
    }
    expect(pl.language).toBe('pl-PL')
    expect(el.language).toBe('el-GR')
    expect(pl.t('title.deposit')).not.toBe(el.t('title.deposit'))
  })

  test('each tree renders with the instance its provider passes, not a shared default', () => {
    const pl = createI18nFor('pl-PL', messages('pl-PL'))
    const el = createI18nFor('el-GR', messages('el-GR'))
    const render = (i18n: typeof pl) => renderToString(createElement(I18nextProvider, { i18n }, createElement(Title)))
    for (let round = 0; round < 3; round++) {
      expect(render(pl)).toBe(`<h1>${(messages('pl-PL').title as Tree).deposit}</h1>`)
      expect(render(el)).toBe(`<h1>${(messages('el-GR').title as Tree).deposit}</h1>`)
    }
    // Without a provider there is no instance at all: nothing was registered globally.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(renderToString(createElement(Title))).toBe('<h1>title.deposit</h1>')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  test('nested keys, hyphenated keys and {name} placeholders', () => {
    const { t } = createI18nFor('pt-BR', messages('pt-BR'))
    const raw = new Map(flatten(messages('pt-BR')))
    expect(t('amount.helper', { min: 'A', max: 'B' })).toBe('Entre A e B')
    expect(t('methods.instant-transfer')).toBe(raw.get('methods.instant-transfer'))
    expect(t('hints.e-wallet')).toBe(raw.get('hints.e-wallet'))
  })

  // check-i18n keeps vue-i18n-only syntax out of the files, so i18next and
  // vue-i18n both render each message exactly as written.
  test.each(locales)('%s: every message renders as written, placeholders filled', (locale) => {
    const { t } = createI18nFor(locale, messages(locale))
    for (const [key, value] of flatten(messages(locale))) {
      // Built from the message itself, so its type can't name the placeholders: an options object for any key.
      const vars: TOptions = Object.fromEntries([...value.matchAll(/\{(\w+)\}/g)].map(([, name]) => [name!, `<${name}>`]))
      expect(t(key, vars), key).toBe(value.replace(/\{(\w+)\}/g, (_, name: string) => `<${name}>`))
    }
  })
})

test('formats money for the locale, outside the i18n library', () => {
  expect(createMoneyFormatter('pt-BR', 'BRL')(250)).toBe('R$\u00a0250,00')
})
