import { describe, expect, test } from 'vitest'
import { buildCheckoutModel } from '../../src/checkout/model'
import { STATIC_FLAGS } from '../../src/services/flags'
import { initStoresStep } from '../../src/startup/chain'
import { resolveRuntimeContext } from '../../src/startup/runtime-context'
import { createAppStore } from '../../src/stores/store'
import eligibility from '../../fixtures/eligibility/ro-withdrawal.json'
import messages from '../../fixtures/i18n/ro-RO.json'
import player from '../../fixtures/player/ro.json'

const build = { variant: 'react-spa', entry: 'spa' as const, version: '1.2.0' }
const roWithdrawal = () => resolveRuntimeContext({ host: 'ro.localhost', pathname: '/', search: '?locale=ro-RO&page=withdrawal' }, build)

describe('runtime context', () => {
  test('market from the host, the rest from the query, never from the path', () => {
    const context = resolveRuntimeContext({ host: 'ro.localhost:8080', pathname: '/anything/else.html', search: '?locale=ro-RO&page=withdrawal&theme=dark&channel=ios' }, build)
    expect(context.page).toEqual({ market: 'ro', locale: 'ro-RO', journey: 'withdrawal', version: null })
    expect(context).toMatchObject({ exact: true, theme: 'dark', url: { channel: 'ios', theme: 'dark' } })
  })
})

describe('store and the checkout model', () => {
  test('immutable updates: every change is a new state object', () => {
    const store = createAppStore()
    const before = store.getState()
    let calls = 0
    store.subscribe(() => calls++)
    store.setContext(roWithdrawal())
    expect(store.getState()).not.toBe(before)
    expect(before.foundations.context).toBeNull()
    expect(calls).toBe(1)
  })

  test('no model until payments are resolved', () => {
    const store = createAppStore()
    store.setContext(roWithdrawal())
    expect(buildCheckoutModel(store.getState())).toBeNull()
  })

  test('live session: the real empty state, because this player really has no account', () => {
    const store = createAppStore()
    const context = roWithdrawal()
    store.setContext(context)
    initStoresStep(store, context, { player: player as never, eligibility: eligibility as never, messages, flags: STATIC_FLAGS }, {})
    const model = buildCheckoutModel(store.getState())!
    expect(model.bankAccount).toEqual({ kind: 'none' })
    expect(model.player).toEqual({ name: 'Ioana Marin', balance: 120 })
    expect(model.t('bankAccount.empty')).toBe('Niciun cont bancar salvat')
    expect(model.selected).toBe('bank-transfer')
  })

  test('without a live session the bank account is unknown (neutral), never "none"', () => {
    const store = createAppStore()
    store.setContext(roWithdrawal())
    store.setMessages(messages, 'stand-in')
    store.setSession(null, eligibility as never, 'stand-in')
    store.setResolved([{ id: 'bank-transfer', min: 20, max: 10000 }], 'bank-transfer')
    const model = buildCheckoutModel(store.getState())!
    expect(model.bankAccount).toEqual({ kind: 'unknown' })
    expect(model.player).toBeNull()
  })

  test('select ignores unknown methods', () => {
    const store = createAppStore()
    store.setResolved([{ id: 'card', min: 1, max: 2 }], 'card')
    store.select('nope')
    expect(store.getState().payments.selected).toBe('card')
  })
})
