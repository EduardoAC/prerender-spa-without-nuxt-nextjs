import { describe, expect, test } from 'vitest'
import markets from '../../src/contract/markets.json'
import {
  allPageModels,
  canonicalFile,
  canonicaliseLocale,
  type MarketsConfig,
  pageFromPath,
  pageModelFromCanonicalPath,
  resolvePageModel,
  resolvePageModelOrDefault,
} from '../../src/contract/page-model'

const config = markets as MarketsConfig
const at = (host: string, path: string, search: string) => resolvePageModel({ host, pathname: path, search }, config)

describe('page model: normalise → split → validate → canonical', () => {
  test('production host, page in the path, locale in the query', () => {
    const result = at('checkout.prerender-pay.pl', '/deposit', '?locale=pl-PL')
    expect(result).toEqual({ ok: true, model: { market: 'pl', locale: 'pl-PL', journey: 'deposit', version: null } })
    if (result.ok) expect(canonicalFile(result.model)).toBe('ssg/pl/pl-PL/deposit/index.html')
  })

  test('a v1.2.0 segment before the page pins the release', () => {
    const result = at('checkout.prerender-pay.pl', '/v1.2.0/withdrawal', '?locale=en-GB')
    expect(result).toEqual({ ok: true, model: { market: 'pl', locale: 'en-GB', journey: 'withdrawal', version: '1.2.0' } })
    if (result.ok) expect(canonicalFile(result.model)).toBe('ssg/pl/en-GB/withdrawal/index-v1.2.0.html')
  })

  test('the page is the last segment, after a variant prefix and a version', () => {
    expect(pageFromPath('/vue-ssg/v1.2.0/deposit')).toEqual({ journey: 'deposit', version: '1.2.0' })
    expect(pageFromPath('/vue-ssg/deposit/')).toEqual({ journey: 'deposit', version: null })
    expect(pageFromPath('/v1.2.0')).toEqual({ journey: null, version: '1.2.0' })
    expect(pageFromPath('/')).toEqual({ journey: null, version: null })
  })

  test('com.br maps to br, local hosts work, ports are ignored', () => {
    expect(at('checkout.prerender-pay.com.br', '/withdrawal', '?locale=pt-BR')).toMatchObject({ ok: true, model: { market: 'br' } })
    expect(at('gr.localhost:8080', '/vue-spa/deposit', '?locale=el-GR')).toMatchObject({ ok: true, model: { market: 'gr', version: null } })
    expect(at('checkout.prerender-pay.gr:8443', '/vue-spa/v1.2.0/deposit', '?locale=es-ES')).toMatchObject({ ok: true, model: { market: 'gr', locale: 'es-ES', version: '1.2.0' } })
  })

  test('normalises case', () => {
    expect(canonicaliseLocale('PL-pl')).toBe('pl-PL')
    expect(at('CHECKOUT.PRERENDER-PAY.PL', '/V1.2.0/Deposit', '?LOCALE=pl-pl')).toMatchObject({ ok: true, model: { locale: 'pl-PL', journey: 'deposit', version: '1.2.0' } })
  })

  test('English and Spanish in every market; rejects a locale from another market and unknown pages', () => {
    for (const host of ['checkout.prerender-pay.pl', 'checkout.prerender-pay.ro', 'checkout.prerender-pay.gr', 'checkout.prerender-pay.com.br']) {
      expect(at(host, '/deposit', '?locale=en-GB')).toMatchObject({ ok: true })
      expect(at(host, '/deposit', '?locale=es-ES')).toMatchObject({ ok: true })
    }
    expect(at('pl.localhost', '/deposit', '?locale=pt-BR')).toEqual({ ok: false, reason: 'unknown-locale' })
    expect(at('pl.localhost', '/bonus', '?locale=pl-PL')).toEqual({ ok: false, reason: 'unknown-journey' })
    expect(at('pl.localhost', '/', '?locale=pl-PL&page=deposit')).toEqual({ ok: false, reason: 'unknown-journey' })
    expect(at('example.com', '/deposit', '?locale=pl-PL')).toEqual({ ok: false, reason: 'unknown-market' })
  })

  test('?market= is only a fallback', () => {
    expect(at('d123.cloudfront.net', '/deposit', '?market=ro&locale=ro-RO')).toMatchObject({ ok: true, model: { market: 'ro' } })
    expect(at('pl.localhost', '/deposit', '?market=ro&locale=ro-RO')).toEqual({ ok: false, reason: 'unknown-locale' })
  })

  test('defaults for anything the URL does not name', () => {
    expect(resolvePageModelOrDefault({ host: 'gr.localhost', pathname: '/', search: '' }, config)).toEqual({ market: 'gr', locale: 'el-GR', journey: 'deposit', version: null })
  })

  test('routes are the dimensions: 26 pages, and paths round-trip', () => {
    const pages = allPageModels(config)
    expect(pages).toHaveLength(26)
    for (const page of pages) {
      expect(pageModelFromCanonicalPath(`/ssg/${page.market}/${page.locale}/${page.journey}/`, config)).toEqual({ ...page, version: null })
    }
  })
})
