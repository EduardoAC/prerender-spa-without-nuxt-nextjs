// Browser entry for prerendered pages. Error monitoring first, restore the
// build-time state, run the whole client upgrade, and only then mount.
//
// No hydration: createRoot (not hydrateRoot) clears the container on its
// first commit, so the live render REPLACES the prerendered DOM. The
// prerendered form stays on screen until then. Same model as the Vue wrapper.
//
// i18next: the build rendered each page with its own instance; the browser
// builds a new one after the upgrade, before the mount (see start()).
import '@/index.css'
import { createRoot } from 'react-dom/client'
import { I18nextProvider } from 'react-i18next'
import { createI18nFor } from '@/services/i18n'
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
    createLogger(__PRERENDER_PAY_VARIANT__).error('client upgrade failed', error)
    store.setError(error instanceof Error ? error.message : String(error))
  }
  // A new i18next instance from the translations chunk the upgrade loaded (or,
  // if it failed, the restored build-time ones), for the locale the URL names.
  // Same file as the build's, so the live render draws the prerendered text.
  const { context, messages } = store.getState().foundations
  if (!context || !messages) throw new Error('No runtime context or translations to build i18next from')
  const i18n = createI18nFor(context.page.locale, messages)
  createRoot(document.getElementById('root')!).render(
    <StoreProvider store={store}>
      <I18nextProvider i18n={i18n}>
        <CheckoutPage onReady={onReady} />
      </I18nextProvider>
    </StoreProvider>,
  )
}

void start()
