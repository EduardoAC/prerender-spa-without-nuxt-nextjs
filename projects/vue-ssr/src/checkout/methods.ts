import { defineAsyncComponent } from 'vue'
import type { MethodComponents } from '~/components/checkout/types'

// One chunk per method, as in the SPA. On the server the default method's
// chunk renders into the HTML; in the browser Nuxt preloads it for hydration.
export const methodComponents: MethodComponents = {
  'instant-transfer': defineAsyncComponent(() => import('~/components/methods/InstantTransferForm.vue')),
  card: defineAsyncComponent(() => import('~/components/methods/CardForm.vue')),
  'e-wallet': defineAsyncComponent(() => import('~/components/methods/EWalletForm.vue')),
  'bank-transfer': defineAsyncComponent(() => import('~/components/methods/BankTransferForm.vue')),
}
