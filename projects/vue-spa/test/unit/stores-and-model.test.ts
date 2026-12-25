import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, test } from 'vitest'
import { useCheckoutModel } from '../../src/checkout/model'
import { initStoresStep } from '../../src/startup/chain'
import { resolveRuntimeContext } from '../../src/startup/runtime-context'
import { useFoundationsStore } from '../../src/stores/foundations'
import { usePaymentsStore } from '../../src/stores/payments'
import { useSessionStore } from '../../src/stores/session'
import { STATIC_FLAGS } from '../../src/services/flags'
import player from '../../fixtures/player/ro.json'
import eligibility from '../../fixtures/eligibility/ro-withdrawal.json'
import messages from '../../fixtures/i18n/ro-RO.json'

const build = { variant: 'vue-spa', entry: 'spa' as const, version: '1.2.0' }

beforeEach(() => setActivePinia(createPinia()))

describe('runtime context', () => {
  test('market from the host, the rest from the query, never from the path', () => {
    const context = resolveRuntimeContext({ host: 'ro.localhost:8080', pathname: '/anything/else.html', search: '?locale=ro-RO&page=withdrawal&theme=dark&channel=ios' }, build)
    expect(context.page).toEqual({ market: 'ro', locale: 'ro-RO', journey: 'withdrawal', version: null })
    expect(context).toMatchObject({ exact: true, theme: 'dark', url: { channel: 'ios', theme: 'dark' } })
  })
})

describe('stores and the checkout model', () => {
  test('no model until payments are resolved', () => {
    useFoundationsStore().setContext(resolveRuntimeContext({ host: 'ro.localhost', pathname: '/', search: '?locale=ro-RO&page=withdrawal' }, build))
    expect(useCheckoutModel().value).toBeNull()
  })

  test('live session: the real empty state, because this player really has no account', () => {
    const context = resolveRuntimeContext({ host: 'ro.localhost', pathname: '/', search: '?locale=ro-RO&page=withdrawal' }, build)
    useFoundationsStore().setContext(context)
    initStoresStep(context, { player: player as never, eligibility: eligibility as never, messages, flags: STATIC_FLAGS }, {})
    const model = useCheckoutModel().value!
    expect(model.bankAccount).toEqual({ kind: 'none' })
    expect(model.player).toEqual({ name: 'Ioana Marin', balance: 120 })
    expect(model.t('bankAccount.empty')).toBe('Niciun cont bancar salvat')
    expect(model.selected).toBe('bank-transfer')
  })

  test('without a live session the bank account is unknown (neutral), never "none"', () => {
    const context = resolveRuntimeContext({ host: 'ro.localhost', pathname: '/', search: '?locale=ro-RO&page=withdrawal' }, build)
    useFoundationsStore().setContext(context)
    useFoundationsStore().setMessages(messages, 'stand-in')
    useSessionStore().setSession(null, eligibility as never, 'stand-in')
    usePaymentsStore().setResolved([{ id: 'bank-transfer', min: 20, max: 10000 }], 'bank-transfer')
    const model = useCheckoutModel().value!
    expect(model.bankAccount).toEqual({ kind: 'unknown' })
    expect(model.player).toBeNull()
  })

  test('select ignores unknown methods', () => {
    const payments = usePaymentsStore()
    payments.setResolved([{ id: 'card', min: 1, max: 2 }], 'card')
    payments.select('nope')
    expect(payments.selected).toBe('card')
  })
})
