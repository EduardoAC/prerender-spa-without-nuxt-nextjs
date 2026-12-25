import type { AppState } from '@/stores/store'

declare global {
  interface Window {
    /** The build-time state, serialised into every prerendered page. */
    __INITIAL_STATE__?: AppState
  }
}
