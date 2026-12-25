import { defineAsyncComponent } from 'vue'
import type { MethodComponents } from '@/components/checkout/types'

/**
 * Start-up chain step 6: each enabled method is its own async chunk. A chunk
 * is requested only when its form renders, which is after the live calls and
 * payments resolution: one more round trip before Ready. Dynamic loading saves
 * bytes, but it serialises start-up.
 *
 * (The prerender entry can't use this map: a build-time render doesn't wait
 * for lazy chunks. It imports every method eagerly instead.)
 */
export const lazyMethods: MethodComponents = {
  'instant-transfer': defineAsyncComponent(() => import('@/components/methods/InstantTransferForm.vue')),
  card: defineAsyncComponent(() => import('@/components/methods/CardForm.vue')),
  'e-wallet': defineAsyncComponent(() => import('@/components/methods/EWalletForm.vue')),
  'bank-transfer': defineAsyncComponent(() => import('@/components/methods/BankTransferForm.vue')),
}
