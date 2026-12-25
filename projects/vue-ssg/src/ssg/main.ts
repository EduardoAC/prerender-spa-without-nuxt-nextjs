// Prerender entry (vite-ssg). The same file runs twice:
//
//  - At build time, on Node, once per market × locale × journey: stand-ins
//    fill the stores, the page renders to HTML, and the Pinia state is
//    serialised into the page (`window.__INITIAL_STATE__`).
//  - In the browser: error monitoring first, restore Pinia, run the whole
//    client upgrade, and only then mount. No hydration: vite-ssg uses
//    `createApp` (not `createSSRApp`) unless `hydration: true`, and Vue's
//    `mount` clears the container, so the live render REPLACES the
//    prerendered DOM. The prerendered form stays on screen until then.
//
// vue-i18n: a new instance per prerendered page (from the locale's JSON,
// bundled into the build, no network) and a new one in the browser, built
// from the translations the upgrade fetched, installed before the mount. The
// two hold the same file, so the live render draws the prerendered text.
import '@/index.css'
import { createPinia, type Pinia } from 'pinia'
import type { App } from 'vue'
import { ViteSSG } from 'vite-ssg'
import type { RouteRecordRaw } from 'vue-router'
import { createI18nFor } from '@/services/i18n'
import { createLogger } from '@/services/logger'
import { MONITORING_CONFIG, startMonitoring } from '@/services/monitoring'
import { mark } from '@/startup/chain'
import { useFoundationsStore } from '@/stores/foundations'
import { usePaymentsStore } from '@/stores/payments'
import CheckoutPage from './CheckoutPage.vue'
import { READY } from './keys'
import Root from './Root.vue'
import { triggerClientUpgrade } from './upgrade'

// Side-effect guard: monitoring and metrics never run during the build.
if (!import.meta.env.SSR) {
  mark('bootstrap')
  startMonitoring(MONITORING_CONFIG) // first, with the one shared config
}

// The browser URL is the versioned file (`/vue-ssg/index-v1.2.0.html?…`),
// whatever page the edge served, so one catch-all route renders the page;
// the page model comes from the host and query, never from the route.
/** A new vue-i18n instance from the page's translations in the store. */
function installI18n(app: App, pinia: Pinia) {
  const { context, messages } = useFoundationsStore(pinia)
  if (!context || !messages) throw new Error('No runtime context or translations to build vue-i18n from')
  app.use(createI18nFor(context.page.locale, messages))
}

const routes: RouteRecordRaw[] = [{ path: '/:pathMatch(.*)*', component: CheckoutPage }]

export const createApp = ViteSSG(
  Root,
  { routes, base: `/${__ACME_VARIANT__}/` },
  async ({ app, initialState, routePath }) => {
    const pinia = createPinia()
    app.use(pinia)

    if (import.meta.env.SSR) {
      // vite-ssg also calls this once with no route, only to read the routes.
      if (!routePath) return
      const { applyStandIns } = await import('./stand-ins')
      applyStandIns(pinia, routePath)
      installI18n(app, pinia)
      initialState.pinia = pinia.state.value
      return
    }

    // Restore the build-time state, so nothing renders from nothing.
    if (initialState.pinia) pinia.state.value = initialState.pinia
    mark('restored')
    try {
      const { collector } = await triggerClientUpgrade({ pinia, location: window.location, root: document.documentElement })
      app.provide(READY, () => collector.markReady())
    } catch (error) {
      createLogger(__ACME_VARIANT__).error('client upgrade failed', error)
      usePaymentsStore(pinia).setError(error instanceof Error ? error.message : String(error))
    }
    // The translations the upgrade fetched (or, if it failed, the restored
    // build-time ones), for the locale the URL names. vite-ssg mounts next.
    installI18n(app, pinia)
  },
  { useHead: false },
)
