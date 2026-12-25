import { describe, expect, test } from 'vitest'
import { buildCheckoutModel } from '../../src/spa/checkout/model'
import markets from '../../src/spa/contract/markets.json'
import type { MarketsConfig } from '../../src/spa/contract/page-model'
import { createAppStore } from '../../src/spa/stores/store'
import { pages, render } from '../../src/ssg/entry-server'
import { applyStandIns, standInEligibility } from '../../src/ssg/stand-ins'

describe('routes are the dimensions', () => {
  test('one page per market × locale × journey', () => {
    expect(pages()).toHaveLength(10)
    expect(pages()).toContainEqual({ market: 'pl', locale: 'pl-PL', journey: 'deposit' })
  })
})

describe('build-time stand-ins', () => {
  test('full eligibility: every method of the market, enabled', () => {
    const config = markets as MarketsConfig
    for (const [market, marketConfig] of Object.entries(config.markets)) {
      for (const journey of config.journeys) {
        const methods = standInEligibility({ market, journey }).methods
        expect(methods.map((m) => m.id)).toEqual(marketConfig.methods[journey])
        expect(methods.every((m) => m.enabled)).toBe(true)
      }
    }
  })

  test('no player, no channel, and a neutral bank account: nothing the build cannot know', () => {
    const store = createAppStore()
    applyStandIns(store, '/ro/ro-RO/withdrawal/')
    const state = store.getState()
    expect(state.session.player).toBeNull()
    expect(state.session.source).toBe('stand-in')
    // Honest optionality: the channel stays undefined until the host says it.
    expect(state.configuration.settings).toEqual({ theme: 'light' })
    expect(state.configuration.handshake).toBe('build')
    expect(state.payments.defaultMethod).toBe('bank-transfer')
    const model = buildCheckoutModel(state)!
    expect(model.bankAccount).toEqual({ kind: 'unknown' })
    expect(model.t('title.withdrawal')).toBe('Retrage din cont')
  })

  test('refuses a route that is not a page', () => {
    expect(() => applyStandIns(createAppStore(), '/pl/pt-BR/deposit/')).toThrow(/Not a prerender route/)
  })
})

describe('server render', () => {
  test('renders the form, with stand-in state, and no effects', () => {
    const { html, state } = render({ market: 'gr', locale: 'el-GR', journey: 'deposit' })
    expect(html).toContain('data-testid="form-card"')
    expect(html).toContain('data-testid="player-card" data-state="placeholder"')
    // The card SDK is not mounted at build time: its effect never runs on the server.
    expect(html).not.toContain('data-card-sdk')
    expect(state.foundations.source).toBe('stand-in')
  })
})
