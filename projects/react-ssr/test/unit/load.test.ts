import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { loadCheckout } from '../../src/checkout/load'
import { buildCheckoutModel } from '../../src/checkout/model'
import { createI18nFor } from '../../src/services/i18n'

const fixtures = new URL('../../fixtures/', import.meta.url)
const calls: string[] = []
const getJson = async <T,>(path: string): Promise<T> => {
  calls.push(path)
  const url = new URL(path, 'http://x')
  const file = path.includes('/player')
    ? `player/${path.split('/')[2]}.json`
    : `eligibility/${path.split('/')[2]}-${url.searchParams.get('journey')}.json`
  return JSON.parse(readFileSync(new URL(file, fixtures), 'utf8')) as T
}
const at = (host: string, page: string, search: string) => ({ host, pathname: `/react-ssr/v1.2.0/${page}`, search })

describe('server-side loading', () => {
  test('page model from the host and query; two API calls and the translations file; payments resolved', async () => {
    calls.length = 0
    const data = await loadCheckout(at('checkout.prerender-pay.com.br', 'deposit', '?locale=pt-BR'), getJson)
    expect(data.page).toEqual({ market: 'br', locale: 'pt-BR', journey: 'deposit', version: '1.2.0' })
    expect(data.exact).toBe(true)
    expect(calls.sort()).toEqual(['/api/br/eligibility?journey=deposit', '/api/br/player'])
    expect(data.messages).toEqual(JSON.parse(readFileSync(new URL('../../src/translations/pt-BR.json', import.meta.url), 'utf8')))
    expect(data.methods.map((m) => m.id)).toEqual(['instant-transfer', 'card'])
    expect(data.defaultMethod).toBe('instant-transfer')
    expect(data.apiMs).toBeGreaterThanOrEqual(0)
  })

  test('the URL preselects a method on the server', async () => {
    const data = await loadCheckout(at('pl.localhost:3002', 'deposit', '?locale=pl-PL&method=card&theme=dark'), getJson)
    expect(data.defaultMethod).toBe('card')
    expect(data.url).toEqual({ preselectedMethod: 'card', theme: 'dark' })
  })

  test('an invalid combination renders the market defaults', async () => {
    const data = await loadCheckout(at('gr.localhost', 'bonus', '?locale=pt-BR'), getJson)
    expect(data.exact).toBe(false)
    expect(data.page).toMatchObject({ market: 'gr', locale: 'el-GR', journey: 'deposit' })
  })
})

describe('view model', () => {
  test('the live session decides the bank account state on the server', async () => {
    const ro = await loadCheckout(at('ro.localhost', 'withdrawal', '?locale=ro-RO'), getJson)
    expect(buildCheckoutModel(ro, ro.defaultMethod).bankAccount).toEqual({ kind: 'none' })
    const pl = await loadCheckout(at('pl.localhost', 'withdrawal', '?locale=pl-PL'), getJson)
    const model = buildCheckoutModel(pl, 'bank-transfer')
    expect(model.bankAccount).toEqual({ kind: 'saved', label: 'PL •• 1234' })
    expect(model.player).toEqual({ name: 'Jan Nowak', balance: 480.5 })
    // The request's own translations, through an i18next instance made for it.
    expect(createI18nFor(pl.page.locale, pl.messages).t('submit.withdrawal')).toBe('Wypłać teraz')
  })
})
