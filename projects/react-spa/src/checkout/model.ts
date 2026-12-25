import { useMemo } from 'react'
import type { BankAccountState, CheckoutModel, MarketId } from '@/components/checkout/types'
import { createMoneyFormatter } from '@/services/money'
import { MARKETS } from '@/startup/runtime-context'
import { type AppState, useAppState } from '@/stores/store'

/**
 * Builds the checkout's view model from the three state phases. null until
 * payments are resolved. Text is not in the model: components translate with
 * react-i18next's useTranslation(), from the instance their provider passes.
 */
export function buildCheckoutModel(state: AppState): CheckoutModel | null {
  const { foundations, session, payments } = state
  const context = foundations.context
  if (!context || payments.status !== 'resolved' || !payments.defaultMethod || !payments.selected) return null
  const { market, locale, journey } = context.page
  const currency = MARKETS.markets[market]!.currency
  const player = session.player
  const bankAccount: BankAccountState =
    session.source !== 'live' || !player
      ? { kind: 'unknown' }
      : player.bankAccount
        ? { kind: 'saved', label: player.bankAccount.label }
        : { kind: 'none' }
  return {
    market: market as MarketId, // the page model only resolves markets listed in markets.json
    locale,
    journey,
    currency,
    formatMoney: createMoneyFormatter(locale, currency),
    player: player ? { name: player.name, balance: player.balance } : null,
    bankAccount,
    methods: payments.methods,
    defaultMethod: payments.defaultMethod,
    selected: payments.selected,
  }
}

export function useCheckoutModel(): CheckoutModel | null {
  const state = useAppState()
  return useMemo(() => buildCheckoutModel(state), [state])
}
