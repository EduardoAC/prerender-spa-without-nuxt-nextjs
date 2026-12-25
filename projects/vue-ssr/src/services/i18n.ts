import { createI18n } from 'vue-i18n'
import type { Messages } from './api'

/**
 * A new vue-i18n instance for one locale and its messages: one per SPA start,
 * one per prerendered page and one per SSR request. Never a module-level
 * instance: a build loop or a server renders many pages in one process, and a
 * shared instance would carry one page's locale into the next.
 *
 * The locale is already resolved by the page model (markets.json), so there is
 * no language detection and no fallback locale: these are the only messages.
 * The text library handles text only; money keeps its own Intl formatter.
 */
export function createI18nFor(locale: string, messages: Messages) {
  return createI18n({
    legacy: false,
    locale,
    fallbackLocale: false,
    messages: { [locale]: messages },
    // No fallback locale, so a fallback warning would only repeat the missing-key one.
    fallbackWarn: false,
  })
}

export type CheckoutI18n = ReturnType<typeof createI18nFor>
