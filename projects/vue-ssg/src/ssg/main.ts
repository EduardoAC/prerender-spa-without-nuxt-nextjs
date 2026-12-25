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
// vue-i18n: a new instance per prerendered page, from the SPA's own
// translation file for the locale (bundled into the server build, no network),
// and a new one in the browser, built from the translations chunk the upgrade
// loaded, installed before the mount. Both come from the same file in the same
// build, so the live render draws the prerendered text.
import '@/index.css'
import { createPinia } from 'pinia'
import { ViteSSG } from 'vite-ssg'
import type { RouteRecordRaw } from 'vue-router'
import { createLogger } from '@/services/logger'
import { MONITORING_CONFIG, startMonitoring } from '@/services/monitoring'
import { mark } from '@/startup/chain'
import { createI18nFor, type LocaleMessages, loadTranslations } from '@/i18n'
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

// The browser URL is the page path (`/vue-ssg/v1.2.0/deposit?locale=…`),
// whatever file the edge served, so one catch-all route renders the page;
// the page model comes from the URL (pageFromPath), not from the router.
const routes: RouteRecordRaw[] = [{ path: '/:pathMatch(.*)*', component: CheckoutPage }]

export const createApp = ViteSSG(
  Root,
  { routes, base: `/${__PRERENDER_PAY_VARIANT__}/` },
  async ({ app, initialState, routePath }) => {
    const pinia = createPinia()
    app.use(pinia)

    if (import.meta.env.SSR) {
      // vite-ssg also calls this once with no route, only to read the routes.
      if (!routePath) return
      const { applyStandIns, standInTranslations } = await import('./stand-ins')
      const { page } = applyStandIns(pinia, routePath)
      app.use(createI18nFor(page.locale, standInTranslations(page.locale)))
      initialState.pinia = pinia.state.value
      return
    }

    // Restore the build-time state, so nothing renders from nothing.
    if (initialState.pinia) pinia.state.value = initialState.pinia
    mark('restored')
    let messages: LocaleMessages | null = null
    try {
      const upgrade = await triggerClientUpgrade({ pinia, location: window.location, root: document.documentElement })
      messages = upgrade.messages
      app.provide(READY, () => upgrade.collector.markReady())
    } catch (error) {
      createLogger(__PRERENDER_PAY_VARIANT__).error('client upgrade failed', error)
      usePaymentsStore(pinia).setError(error instanceof Error ? error.message : String(error))
    }
    // The translations the upgrade loaded, for the locale the URL names. If it
    // failed before they arrived, load them on their own: the error state
    // still renders inside the translated page. If even that chunk fails, the
    // last resort is no messages at all (vue-i18n then shows the keys), so the
    // page still mounts and reports the error. vite-ssg mounts next.
    const locale = useFoundationsStore(pinia).context!.page.locale
    const NO_MESSAGES = {} as LocaleMessages
    app.use(createI18nFor(locale, messages ?? (await loadTranslations(locale).catch(() => NO_MESSAGES))))
  },
  { useHead: false },
)
