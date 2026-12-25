import { defineStore } from 'pinia'
import type { Messages } from '@/services/api'
import type { RuntimeContext } from '@/startup/runtime-context'

/**
 * Phase 1 of 3, foundations: the runtime context and translations. The
 * logger, the vue-i18n instance and the host adapter that go with them are
 * services, not state (see services/), because they can't be serialised: the
 * store keeps the messages, and each entry builds its i18n instance from them.
 *
 * Each phase is typed honestly: a value is `null` until the lifecycle has
 * really produced it, and `source` says whether it is a build-time stand-in.
 */
export type Source = 'stand-in' | 'live'

export const useFoundationsStore = defineStore('foundations', {
  state: () => ({
    context: null as RuntimeContext | null,
    messages: null as Messages | null,
    source: null as Source | null,
  }),
  actions: {
    setContext(context: RuntimeContext) {
      this.context = context
    },
    setMessages(messages: Messages, source: Source) {
      this.messages = messages
      this.source = source
    },
  },
})
