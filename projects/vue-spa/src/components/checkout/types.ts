import type { Component } from 'vue'

/** Session-dependent: unknown until the live session says otherwise. */
export type BankAccountState = { kind: 'unknown' } | { kind: 'none' } | { kind: 'saved'; label: string }

export interface CheckoutMethod {
  id: string
  min: number
  max: number
}

/**
 * Everything the checkout UI needs, already resolved. The components are
 * presentational, so the SPA, the prerender build and the SSR app all render
 * the same markup from the same model.
 */
export interface CheckoutModel {
  market: string
  locale: string
  journey: 'deposit' | 'withdrawal'
  currency: string
  t: (key: string, vars?: Record<string, string | number>) => string
  formatMoney: (amount: number) => string
  /** null → neutral placeholder (no session yet, e.g. at build time). */
  player: { name: string; balance: number } | null
  bankAccount: BankAccountState
  methods: CheckoutMethod[]
  defaultMethod: string
  selected: string
}

/** Method id → form component. Lazy in the SPA, eager in the prerender entry. */
export type MethodComponents = Record<string, Component>
