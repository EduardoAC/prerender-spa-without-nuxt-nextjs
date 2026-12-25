// One chunk per method, as in the SPA. `next/dynamic` renders the form on the
// server and preloads its chunk for hydration.
import dynamic from 'next/dynamic'
import type { MethodComponents } from '@/components/checkout/types'

export const methodComponents: MethodComponents = {
  'instant-transfer': dynamic(() => import('@/components/methods/InstantTransferForm')),
  card: dynamic(() => import('@/components/methods/CardForm')),
  'e-wallet': dynamic(() => import('@/components/methods/EWalletForm')),
  'bank-transfer': dynamic(() => import('@/components/methods/BankTransferForm')),
}
