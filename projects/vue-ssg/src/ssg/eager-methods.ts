// Build-time render can't wait for lazy chunks, so the prerender entry imports
// every method's UI eagerly. Without this the HTML has the frame but no form.
// The cost: the prerender entry ships all four forms up front
// (see `jsBytes` in dist/build-report.json).
import type { MethodComponents } from '@/components/checkout/types'
import BankTransferForm from '@/components/methods/BankTransferForm.vue'
import CardForm from '@/components/methods/CardForm.vue'
import EWalletForm from '@/components/methods/EWalletForm.vue'
import InstantTransferForm from '@/components/methods/InstantTransferForm.vue'

export const eagerMethods: MethodComponents = {
  'instant-transfer': InstantTransferForm,
  card: CardForm,
  'e-wallet': EWalletForm,
  'bank-transfer': BankTransferForm,
}
