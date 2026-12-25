import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { createI18nFor, loadTranslations } from '../../src/i18n'
import { createMoneyFormatter } from '../../src/services/money'

type Tree = { [key: string]: string | Tree }
// The source files, read as plain JSON: what each message must render as.
const dir = new URL('../../src/translations/', import.meta.url)
const locales = readdirSync(dir).map((file) => file.replace(/\.json$/, ''))
const source = (locale: string): Tree => JSON.parse(readFileSync(new URL(`${locale}.json`, dir), 'utf8'))
// What the app gets: the same files through the build, precompiled by the i18n plugin.
const compiled = (locale: string) => loadTranslations(locale)
const flatten = (tree: Tree, prefix = ''): [string, string][] =>
  Object.entries(tree).flatMap(([key, value]) => (typeof value === 'string' ? [[`${prefix}${key}`, value] as [string, string]] : flatten(value, `${prefix}${key}.`)))

describe('createI18nFor', () => {
  test('the messages arrive precompiled: syntax trees, not source strings', async () => {
    const deposit = ((await compiled('pl-PL')).title as Record<string, unknown>).deposit
    expect(typeof deposit).toBe('object')
    expect(JSON.stringify(deposit)).toContain('Zasil swoje konto')
  })

  test('an unknown locale has no translations chunk', async () => {
    await expect(loadTranslations('xx-XX')).rejects.toThrow('No translations for xx-XX')
  })

  test('two instances with different locales, used alternately, never mix text', async () => {
    const pl = createI18nFor('pl-PL', await compiled('pl-PL')).global
    const el = createI18nFor('el-GR', await compiled('el-GR')).global
    const plText = new Map(flatten(source('pl-PL')))
    const elText = new Map(flatten(source('el-GR')))
    const fill = (value: string) => value.replace('{min}', 'A').replace('{max}', 'B')
    for (let round = 0; round < 3; round++) {
      for (const key of plText.keys()) {
        expect(pl.t(key, { min: 'A', max: 'B' })).toBe(fill(plText.get(key)!))
        expect(el.t(key, { min: 'A', max: 'B' })).toBe(fill(elText.get(key)!))
      }
    }
    expect(pl.t('title.deposit')).toBe('Zasil swoje konto')
    expect(pl.t('title.deposit')).not.toBe(el.t('title.deposit'))
    // Each instance knows its own locale only: no shared state, no fallback.
    expect(pl.locale.value).toBe('pl-PL')
    expect(el.locale.value).toBe('el-GR')
    expect(pl.availableLocales).toEqual(['pl-PL'])
    expect(el.availableLocales).toEqual(['el-GR'])
  })

  test('nested keys, hyphenated keys and {name} placeholders', async () => {
    const { t } = createI18nFor('pt-BR', await compiled('pt-BR')).global
    const raw = new Map(flatten(source('pt-BR')))
    expect(t('amount.helper', { min: 'A', max: 'B' })).toBe('Entre A e B')
    expect(t('methods.instant-transfer')).toBe(raw.get('methods.instant-transfer'))
    expect(t('hints.e-wallet')).toBe(raw.get('hints.e-wallet'))
  })

  // check-i18n keeps vue-i18n syntax (@ linked messages, | plurals) out of the
  // files, so vue-i18n renders each message exactly as written, like i18next.
  test.each(locales)('%s: every message renders as written, placeholders filled', async (locale) => {
    const { t } = createI18nFor(locale, await compiled(locale)).global
    for (const [key, value] of flatten(source(locale))) {
      const vars = Object.fromEntries([...value.matchAll(/\{(\w+)\}/g)].map(([, name]) => [name!, `<${name}>`]))
      expect(t(key, vars), key).toBe(value.replace(/\{(\w+)\}/g, (_, name: string) => `<${name}>`))
    }
  })
})

test('formats money for the locale, outside the i18n library', () => {
  expect(createMoneyFormatter('pt-BR', 'BRL')(250)).toBe('R$\u00a0250,00')
})
