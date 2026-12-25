import { defineStore } from 'pinia'
import type { MethodId } from '@/contract/page-model'
import type { ResolvedMethod } from '@/payments/resolve'

export type PaymentsStatus = 'idle' | 'loading' | 'resolved' | 'error'

export const usePaymentsStore = defineStore('payments', {
  state: () => ({
    status: 'idle' as PaymentsStatus,
    methods: [] as ResolvedMethod[],
    defaultMethod: null as MethodId | null,
    selected: null as MethodId | null,
    error: null as string | null,
  }),
  actions: {
    setLoading() {
      this.status = 'loading'
    },
    setResolved(methods: ResolvedMethod[], defaultMethod: MethodId | null) {
      this.methods = methods
      this.defaultMethod = defaultMethod
      this.selected = defaultMethod
      this.status = 'resolved'
    },
    setError(message: string) {
      this.status = 'error'
      this.error = message
    },
    select(method: string) {
      const known = this.methods.find((m) => m.id === method)
      if (known) this.selected = known.id
    },
  },
})
