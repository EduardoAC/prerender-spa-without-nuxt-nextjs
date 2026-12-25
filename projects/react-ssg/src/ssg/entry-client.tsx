// Browser entry for prerendered pages. Error monitoring first, restore the
// build-time state, run the whole client upgrade, and only then mount.
//
// No hydration: createRoot (not hydrateRoot) clears the container on its
// first commit, so the live render REPLACES the prerendered DOM. The
// prerendered form stays on screen until then. Same model as the Vue wrapper.
import '@/index.css'
import { createRoot } from 'react-dom/client'
import { createLogger } from '@/services/logger'
import { MONITORING_CONFIG, startMonitoring } from '@/services/monitoring'
import { mark } from '@/startup/chain'
import { createAppStore, initialState, StoreProvider } from '@/stores/store'
import { CheckoutPage } from './CheckoutPage'
import { triggerClientUpgrade } from './upgrade'

mark('bootstrap')
startMonitoring(MONITORING_CONFIG) // first, with the one shared config

// Restore the build-time state, so nothing renders from nothing.
const store = createAppStore(window.__INITIAL_STATE__ ?? initialState())
mark('restored')

async function start() {
  let onReady: (() => void) | undefined
  try {
    const { collector } = await triggerClientUpgrade({ store, location: window.location, root: document.documentElement })
    onReady = () => collector.markReady()
  } catch (error) {
    createLogger(__ACME_VARIANT__).error('client upgrade failed', error)
    store.setError(error instanceof Error ? error.message : String(error))
  }
  createRoot(document.getElementById('root')!).render(
    <StoreProvider store={store}>
      <CheckoutPage onReady={onReady} />
    </StoreProvider>,
  )
}

void start()
