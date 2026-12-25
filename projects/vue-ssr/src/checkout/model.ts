import type { BankAccountState, CheckoutModel } from '~/components/checkout/types'
import { createMoneyFormatter } from '~/services/money'
import { type CheckoutData, MARKETS } from './load'

/** The same view model the SPA builds from its stores, here from the server's data. Text comes from vue-i18n (plugins/01.checkout.ts). */
export function buildCheckoutModel(data: CheckoutData, selected: string): CheckoutModel {
  const { market, locale, journey } = data.page
  const currency = MARKETS.markets[market]!.currency
  // The session is live on the server, so the real state is known: no placeholder needed.
  const bankAccount: BankAccountState = data.player.bankAccount ? { kind: 'saved', label: data.player.bankAccount.label } : { kind: 'none' }
  return {
    market,
    locale,
    journey,
    currency,
    formatMoney: createMoneyFormatter(locale, currency),
    player: { name: data.player.name, balance: data.player.balance },
    bankAccount,
    methods: data.methods,
    defaultMethod: data.defaultMethod,
    selected,
  }
}
