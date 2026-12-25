import { defineStore } from 'pinia'
import type { RuntimeContext } from '@/startup/runtime-context'

/**
 * Phase 1 of 3, foundations: the runtime context. The logger, the vue-i18n
 * instance and the host adapter that go with it are services, not state (see
 * services/), because they can't be serialised. The messages stay out too:
 * they're part of the build (src/i18n.ts), so each entry loads its
 * locale's chunk and builds its vue-i18n instance from it, and a prerendered
 * page doesn't carry them twice, once as text and once in its state.
 *
 * Each phase is typed honestly: a value is `null` until the lifecycle has
 * really produced it, and `source` says whether it is a build-time stand-in.
 */
export type Source = 'stand-in' | 'live'

export const useFoundationsStore = defineStore('foundations', {
  state: () => ({
    context: null as RuntimeContext | null,
    source: null as Source | null,
  }),
  actions: {
    setContext(context: RuntimeContext, source: Source = 'live') {
      this.context = context
      this.source = source
    },
  },
})
