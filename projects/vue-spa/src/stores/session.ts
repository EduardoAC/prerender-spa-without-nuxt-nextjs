import { defineStore } from 'pinia'
import type { Eligibility, Player } from '@/services/api'
import type { Source } from './foundations'

/**
 * Phase 3 of 3, session: the player and what they may use. At build time
 * there is no player: `player` stays null (the UI shows a neutral
 * placeholder), and eligibility is a stand-in with every method.
 */
export const useSessionStore = defineStore('session', {
  state: () => ({
    player: null as Player | null,
    eligibility: null as Eligibility | null,
    source: null as Source | null,
  }),
  actions: {
    setSession(player: Player | null, eligibility: Eligibility, source: Source) {
      this.player = player
      this.eligibility = eligibility
      this.source = source
    },
  },
})
