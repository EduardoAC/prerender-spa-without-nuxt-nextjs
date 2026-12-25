import { describe, expect, test } from 'vitest'
import markets from '../../src/contract/markets.json'
import {
  allPageModels,
  canonicalFile,
  canonicaliseLocale,
  type MarketsConfig,
  pageModelFromCanonicalPath,
  resolvePageModel,
  resolvePageModelOrDefault,
} from '../../src/contract/page-model'

const config = markets as MarketsConfig
const at = (host: string, path: string, search: string) => resolvePageModel({ host, pathname: path, search }, config)

describe('page model: normalise → split → validate → canonical', () => {
  test('production host, locale and page', () => {
    const result = at('cashier.acme-pay.pl', '/index-v1.2.0.html', '?locale=pl-PL&page=deposit')
    expect(result).toEqual({ ok: true, model: { market: 'pl', locale: 'pl-PL', journey: 'deposit', version: '1.2.0' } })
    if (result.ok) expect(canonicalFile(result.model)).toBe('ssg/pl/pl-PL/deposit/index-v1.2.0.html')
  })

  test('com.br maps to br, local hosts work, ports are ignored', () => {
    expect(at('cashier.acme-pay.com.br', '/', '?locale=pt-BR&page=withdrawal')).toMatchObject({ ok: true, model: { market: 'br' } })
    expect(at('gr.localhost:8080', '/vue-spa/index.html', '?locale=el-GR&page=deposit')).toMatchObject({ ok: true, model: { market: 'gr', version: null } })
  })

  test('normalises case', () => {
    expect(canonicaliseLocale('PL-pl')).toBe('pl-PL')
    expect(at('CASHIER.ACME-PAY.PL', '/index-v1.2.0.html', '?LOCALE=pl-pl&PAGE=Deposit')).toMatchObject({ ok: true, model: { locale: 'pl-PL', journey: 'deposit' } })
  })

  test('rejects a locale from another market and unknown pages', () => {
    expect(at('pl.localhost', '/', '?locale=pt-BR&page=deposit')).toEqual({ ok: false, reason: 'unknown-locale' })
    expect(at('pl.localhost', '/', '?locale=pl-PL&page=bonus')).toEqual({ ok: false, reason: 'unknown-journey' })
    expect(at('example.com', '/', '?locale=pl-PL&page=deposit')).toEqual({ ok: false, reason: 'unknown-market' })
  })

  test('?market= is only a fallback', () => {
    expect(at('d123.cloudfront.net', '/', '?market=ro&locale=ro-RO&page=deposit')).toMatchObject({ ok: true, model: { market: 'ro' } })
    expect(at('pl.localhost', '/', '?market=ro&locale=ro-RO&page=deposit')).toEqual({ ok: false, reason: 'unknown-locale' })
  })

  test('defaults for anything the URL does not name', () => {
    expect(resolvePageModelOrDefault({ host: 'gr.localhost', pathname: '/', search: '' }, config)).toEqual({ market: 'gr', locale: 'el-GR', journey: 'deposit', version: null })
  })

  test('routes are the dimensions: 10 pages, and paths round-trip', () => {
    const pages = allPageModels(config)
    expect(pages).toHaveLength(10)
    for (const page of pages) {
      expect(pageModelFromCanonicalPath(`/ssg/${page.market}/${page.locale}/${page.journey}/`, config)).toEqual({ ...page, version: null })
    }
  })
})
