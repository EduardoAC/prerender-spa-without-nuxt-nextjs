import type { MethodId } from '@/contract/page-model'

export type Flags = Record<`method.${MethodId}`, boolean>

/**
 * Feature flags are static in this demo. They cost no network time, but they
 * are still an explicit step of the start-up chain: a remote flags service
 * would add a round trip here, and it would gate everything after it.
 */
export const STATIC_FLAGS: Flags = {
  'method.instant-transfer': true,
  'method.card': true,
  'method.e-wallet': true,
  'method.bank-transfer': true,
}

export function loadFlags(): Flags {
  return { ...STATIC_FLAGS }
}
