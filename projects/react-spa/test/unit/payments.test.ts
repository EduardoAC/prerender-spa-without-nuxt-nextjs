import { describe, expect, test } from 'vitest'
import markets from '../../src/contract/markets.json'
import type { MarketsConfig } from '../../src/contract/page-model'
import { resolvePayments } from '../../src/payments/resolve'
import { STATIC_FLAGS } from '../../src/services/flags'
import eligibility from '../../fixtures/eligibility/pl-deposit.json'

const config = markets as MarketsConfig
const base = { market: config.markets.pl!, journey: 'deposit' as const, eligibility: eligibility as never, flags: STATIC_FLAGS }

describe('payments resolution: flags × eligibility', () => {
  test('market order, default first', () => {
    const result = resolvePayments(base)
    expect(result.methods.map((m) => m.id)).toEqual(['instant-transfer', 'card', 'e-wallet'])
    expect(result.defaultMethod).toBe('instant-transfer')
  })

  test('a flag turns a method off', () => {
    const result = resolvePayments({ ...base, flags: { ...STATIC_FLAGS, 'method.instant-transfer': false } })
    expect(result.defaultMethod).toBe('card')
  })

  test('ineligible methods are dropped', () => {
    const limited = { ...eligibility, methods: eligibility.methods.map((m) => ({ ...m, enabled: m.id === 'e-wallet' })) }
    expect(resolvePayments({ ...base, eligibility: limited as never }).methods.map((m) => m.id)).toEqual(['e-wallet'])
  })

  test('an available preselected method wins; an unknown one is ignored', () => {
    expect(resolvePayments({ ...base, preselected: 'card' }).defaultMethod).toBe('card')
    expect(resolvePayments({ ...base, preselected: 'bank-transfer' }).defaultMethod).toBe('instant-transfer')
  })
})
