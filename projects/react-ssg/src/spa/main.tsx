// SPA entry. Step 2 of the start-up chain (see startup/chain.ts): by the time
// this runs, the HTML (an empty #root) and the entry JS and CSS have loaded.
import './index.css'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { createMetricsCollector } from '@/contract/metrics'
import { App } from './App'
import { createHostAdapter } from './services/host-adapter'
import { createLogger } from './services/logger'
import { MONITORING_CONFIG, startMonitoring } from './services/monitoring'
import { mark, runStartupChain } from './startup/chain'
import { resolveRuntimeContext } from './startup/runtime-context'
import { createAppStore, StoreProvider } from './stores/store'

mark('bootstrap')
// Error monitoring first, with the one shared config.
startMonitoring(MONITORING_CONFIG)
const logger = createLogger(__PRERENDER_PAY_VARIANT__)

// The runtime context: market from the host, locale, journey and theme from the query.
const context = resolveRuntimeContext(window.location)
document.documentElement.lang = context.page.locale
document.documentElement.classList.toggle('dark', context.theme === 'dark')

const collector = createMetricsCollector({ variant: context.variant, entry: context.entry, page: context.page })
const store = createAppStore()
store.setContext(context)
const root = createRoot(document.getElementById('root')!)
// Paint the skeleton now, synchronously, like the Vue SPA's mount.
flushSync(() =>
  root.render(
    <StoreProvider store={store}>
      <App onReady={() => collector.markReady()} />
    </StoreProvider>,
  ),
)
mark('skeleton')

runStartupChain({
  store,
  context,
  adapter: createHostAdapter({ variant: context.variant, version: context.version }),
  collector,
}).catch((error: unknown) => {
  logger.error('start-up chain failed', error)
  store.setError(error instanceof Error ? error.message : String(error))
})
