// SPA entry. Step 2 of the start-up chain (see startup/chain.ts): by the time
// this runs, the HTML (an empty #app) and the entry JS and CSS have loaded.
import './index.css'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { createMetricsCollector } from '@/contract/metrics'
import App from './App.vue'
import { createHostAdapter } from './services/host-adapter'
import { createLogger } from './services/logger'
import { MONITORING_CONFIG, startMonitoring } from './services/monitoring'
import { mark, runStartupChain } from './startup/chain'
import { resolveRuntimeContext } from './startup/runtime-context'
import { useFoundationsStore } from './stores/foundations'
import { usePaymentsStore } from './stores/payments'

mark('bootstrap')
// Error monitoring first, with the one shared config.
startMonitoring(MONITORING_CONFIG)
const logger = createLogger(__PRERENDER_PAY_VARIANT__)

// The runtime context: market from the host, locale, journey and theme from the query.
const context = resolveRuntimeContext(window.location)
document.documentElement.lang = context.page.locale
document.documentElement.classList.toggle('dark', context.theme === 'dark')

const collector = createMetricsCollector({ variant: context.variant, entry: context.entry, page: context.page })
const pinia = createPinia()
const app = createApp(App, { onReady: () => collector.markReady() })
app.use(pinia)
useFoundationsStore(pinia).setContext(context)
app.mount('#app') // paints the skeleton
mark('skeleton')

runStartupChain({
  app,
  context,
  adapter: createHostAdapter({ variant: context.variant, version: context.version }),
  collector,
}).catch((error: unknown) => {
  logger.error('start-up chain failed', error)
  usePaymentsStore(pinia).setError(error instanceof Error ? error.message : String(error))
})
