// The app state, in the same three phases as the Vue SPA's Pinia stores
// (foundations, configuration, session) plus payments. Each phase is null
// until the lifecycle really produces it, and says where it came from:
// `stand-in` (build time) or `live`.
//
// A tiny external store (no library): plain serialisable state, so the
// prerender wrapper can render it on Node and restore it in the browser.
import { createContext, createElement, type ReactNode, useContext, useSyncExternalStore } from 'react'
import type { PartialHostSettings } from '@/contract/handshake'
import type { MethodId } from '@/contract/page-model'
import type { ResolvedMethod } from '@/payments/resolve'
import type { Eligibility, Player } from '@/services/api'
import type { Messages } from '@/services/i18n'
import type { RuntimeContext } from '@/startup/runtime-context'

export type Source = 'stand-in' | 'live' | null
export type Handshake = 'host' | 'standalone' | 'timeout' | 'build'
export type PaymentsStatus = 'idle' | 'loading' | 'resolved' | 'error'

export interface AppState {
  foundations: { context: RuntimeContext | null; messages: Messages | null; source: Source }
  configuration: { settings: PartialHostSettings | null; handshake: Handshake | null; source: Source }
  session: { player: Player | null; eligibility: Eligibility | null; source: Source }
  payments: { status: PaymentsStatus; methods: ResolvedMethod[]; defaultMethod: MethodId | null; selected: MethodId | null; error: string | null }
}

export const initialState = (): AppState => ({
  foundations: { context: null, messages: null, source: null },
  configuration: { settings: null, handshake: null, source: null },
  session: { player: null, eligibility: null, source: null },
  payments: { status: 'idle', methods: [], defaultMethod: null, selected: null, error: null },
})

export interface AppStore {
  getState(): AppState
  subscribe(listener: () => void): () => void
  setContext(context: RuntimeContext): void
  setMessages(messages: Messages, source: Source): void
  setSettings(settings: PartialHostSettings, handshake: Handshake, source: Source): void
  setSession(player: Player | null, eligibility: Eligibility, source: Source): void
  setLoading(): void
  setResolved(methods: ResolvedMethod[], defaultMethod: MethodId | null): void
  setError(message: string): void
  select(method: string): void
}

export function createAppStore(initial: AppState = initialState()): AppStore {
  let state = initial
  const listeners = new Set<() => void>()
  const update = <K extends keyof AppState>(key: K, patch: Partial<AppState[K]>) => {
    state = { ...state, [key]: { ...state[key], ...patch } }
    for (const listener of listeners) listener()
  }
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setContext: (context) => update('foundations', { context }),
    setMessages: (messages, source) => update('foundations', { messages, source }),
    setSettings: (settings, handshake, source) => update('configuration', { settings, handshake, source }),
    setSession: (player, eligibility, source) => update('session', { player, eligibility, source }),
    setLoading: () => update('payments', { status: 'loading' }),
    setResolved: (methods, defaultMethod) => update('payments', { methods, defaultMethod, selected: defaultMethod, status: 'resolved' }),
    setError: (error) => update('payments', { status: 'error', error }),
    select(method) {
      const known = state.payments.methods.find((m) => m.id === method)
      if (known) update('payments', { selected: known.id })
    },
  }
}

const StoreContext = createContext<AppStore | null>(null)

export function StoreProvider({ store, children }: { store: AppStore; children: ReactNode }) {
  return createElement(StoreContext.Provider, { value: store }, children)
}

export function useAppStore(): AppStore {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useAppStore needs a <StoreProvider>')
  return store
}

/** Subscribe to the whole state (immutable: a new object on every change). */
export function useAppState(): AppState {
  const store = useAppStore()
  return useSyncExternalStore(store.subscribe, store.getState, store.getState)
}
