import { defineStore } from 'pinia'
import type { PartialHostSettings } from '@/contract/handshake'
import type { Source } from './foundations'

/**
 * Phase 2 of 3, configuration: the host settings and the start time. Before
 * the handshake, `channel` is unknown, so the settings type keeps it optional.
 */
export const useConfigurationStore = defineStore('configuration', {
  state: () => ({
    settings: null as PartialHostSettings | null,
    handshake: null as 'host' | 'standalone' | 'timeout' | 'build' | null,
    source: null as Source | null,
  }),
  actions: {
    setSettings(settings: PartialHostSettings, handshake: 'host' | 'standalone' | 'timeout' | 'build', source: Source) {
      this.settings = settings
      this.handshake = handshake
      this.source = source
    },
  },
})
