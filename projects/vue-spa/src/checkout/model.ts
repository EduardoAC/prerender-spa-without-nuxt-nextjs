import { computed } from 'vue'
import type { BankAccountState, CheckoutModel } from '@/components/checkout/types'
import { createMoneyFormatter } from '@/services/money'
import { MARKETS } from '@/startup/runtime-context'
import { useFoundationsStore } from '@/stores/foundations'
import { usePaymentsStore } from '@/stores/payments'
import { useSessionStore } from '@/stores/session'

/**
 * Builds the checkout's view model from the three store phases. null until
 * payments are resolved. Text is not in the model: components translate with
 * vue-i18n's useI18n(), from the instance the entry installed.
 */
export function useCheckoutModel() {
  const foundations = useFoundationsStore()
  const session = useSessionStore()
  const payments = usePaymentsStore()

  return computed<CheckoutModel | null>(() => {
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
      market,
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
  })
}
