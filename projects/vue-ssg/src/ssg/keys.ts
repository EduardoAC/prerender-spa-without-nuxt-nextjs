import type { InjectionKey } from 'vue'

/** Called once, when the live render's default method has mounted. */
export const READY: InjectionKey<() => void> = Symbol('prerender-pay:ready')
