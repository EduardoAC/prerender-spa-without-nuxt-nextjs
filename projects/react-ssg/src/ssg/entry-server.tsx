// Server entry, used only by scripts/prerender.mjs at build time, on Node.
import { renderToString } from 'react-dom/server'
import markets from '@/contract/markets.json'
import { allPageModels, canonicalPath, type MarketsConfig, type PageModel } from '@/contract/page-model'
import { type AppState, createAppStore, StoreProvider } from '@/stores/store'
import { CheckoutPage } from './CheckoutPage'
import { applyStandIns } from './stand-ins'

/** Routes are the dimensions: every allowed market × locale × journey. */
export const pages = () => allPageModels(markets as MarketsConfig)

export function render(page: Omit<PageModel, 'version'>): { html: string; state: AppState } {
  const store = createAppStore()
  applyStandIns(store, `/${canonicalPath(page)}`)
  const html = renderToString(
    <StoreProvider store={store}>
      <CheckoutPage />
    </StoreProvider>,
  )
  return { html, state: store.getState() }
}
