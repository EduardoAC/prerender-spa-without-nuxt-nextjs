import type { ComponentType } from 'react'
import type markets from '@/contract/markets.json'
import type { MethodId } from '@/contract/page-model'

/** A market in markets.json. The page model only resolves markets listed there. */
export type MarketId = keyof (typeof markets)['markets']

/** Session-dependent: unknown until the live session says otherwise. */
export type BankAccountState = { kind: 'unknown' } | { kind: 'none' } | { kind: 'saved'; label: string }

export interface CheckoutMethod {
  id: MethodId
  min: number
  max: number
}

/**
 * Everything the checkout UI needs, already resolved. The components are
 * presentational, so the SPA, the prerender build and the SSR app all render
 * the same markup from the same model.
 */
export interface CheckoutModel {
  market: MarketId
  locale: string
  journey: 'deposit' | 'withdrawal'
  currency: string
  formatMoney: (amount: number) => string
  /** null → neutral placeholder (no session yet, e.g. at build time). */
  player: { name: string; balance: number } | null
  bankAccount: BankAccountState
  methods: CheckoutMethod[]
  defaultMethod: string
  selected: string
}

/** Props every method form receives. Each form calls `onReady` once it is mounted and usable. */
export interface MethodFormProps {
  method: CheckoutMethod
  model: CheckoutModel
  onReady?: () => void
}

export type MethodComponents = Record<string, ComponentType<MethodFormProps>>
