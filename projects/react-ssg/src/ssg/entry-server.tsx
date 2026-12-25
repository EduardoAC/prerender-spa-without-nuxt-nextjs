// Server entry, used only by scripts/prerender.ts at build time, on Node.
import { renderToString } from 'react-dom/server'
import { I18nextProvider } from 'react-i18next'
import markets from '@/contract/markets.json'
import { allPageModels, canonicalPath, type MarketsConfig, type PageModel } from '@/contract/page-model'
import { createI18nFor } from '@/services/i18n'
import { type AppState, createAppStore, StoreProvider } from '@/stores/store'
import { CheckoutPage } from './CheckoutPage'
import { applyStandIns } from './stand-ins'

/** Routes are the dimensions: every allowed market × locale × journey. */
export const pages = () => allPageModels(markets as MarketsConfig)

export function render(page: Omit<PageModel, 'version'>): { html: string; state: AppState } {
  const store = createAppStore()
  applyStandIns(store, `/${canonicalPath(page)}`)
  // A new i18next instance per page, from the SPA's own translation file for
  // the locale, bundled into the server build (no network). Never shared
  // between pages rendered in the same loop.
  const { messages } = store.getState().foundations
  if (!messages) throw new Error(`No translations for ${page.locale}`)
  const i18n = createI18nFor(page.locale, messages)
  const html = renderToString(
    <StoreProvider store={store}>
      <I18nextProvider i18n={i18n}>
        <CheckoutPage prerendering />
      </I18nextProvider>
    </StoreProvider>,
  )
  return { html, state: store.getState() }
}
