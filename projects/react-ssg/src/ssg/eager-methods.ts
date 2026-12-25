// A build-time render can't wait for lazy chunks (renderToString would render
// the Suspense fallback: nothing), so the prerender entry imports every
// method's UI eagerly. The cost: the prerender entry ships all four forms up
// front (see `jsBytes` in dist/build-report.json).
import type { MethodComponents } from '@/components/checkout/types'
import BankTransferForm from '@/components/methods/BankTransferForm'
import CardForm from '@/components/methods/CardForm'
import EWalletForm from '@/components/methods/EWalletForm'
import InstantTransferForm from '@/components/methods/InstantTransferForm'

export const eagerMethods: MethodComponents = {
  'instant-transfer': InstantTransferForm,
  card: CardForm,
  'e-wallet': EWalletForm,
  'bank-transfer': BankTransferForm,
}
