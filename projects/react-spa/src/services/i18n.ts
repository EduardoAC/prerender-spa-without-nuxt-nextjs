import { createInstance, type i18n, type ParseKeys } from 'i18next'
import type reference from '../translations/en-GR.json'

// Typed keys: every locale has the reference locale's keys
// (scripts/check-i18n.ts), so its file is the resource type. With this, `t()`
// accepts only keys that exist, and a typo fails the type-check. The
// placeholders are `{name}`, as configured below.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof reference }
    interpolationPrefix: '{'
    interpolationSuffix: '}'
  }
}

/** Every key in the translation files, as `t()` accepts it. */
export type TranslationKey = ParseKeys

/**
 * One locale's messages: src/translations/{locale}.json, nested keys and
 * string leaves (scripts/check-i18n.ts enforces it). i18next reads them as
 * they are, so they are plain JSON all the way to the instance.
 */
export interface Messages {
  [key: string]: string | Messages
}

/**
 * A new i18next instance for one locale and its messages: one per SPA start,
 * one per prerendered page and one per SSR request. Never a module-level
 * instance: a build loop or a server renders many pages in one process, and a
 * shared instance would carry one page's locale into the next.
 *
 * Each React tree gets its instance from <I18nextProvider>. There is no
 * `.use(initReactI18next)` on purpose: that plugin stores the instance in
 * react-i18next's module-level default, which every tree without a provider
 * would then share (on a server: across requests).
 *
 * The locale is already resolved by the page model (markets.json), so there is
 * no language detection and no fallback locale: these are the only messages.
 * The text library handles text only; money keeps its own Intl formatter.
 */
export function createI18nFor(locale: string, messages: Messages): i18n {
  const instance = createInstance()
  void instance.init({
    lng: locale,
    fallbackLng: false,
    resources: { [locale]: { translation: messages } },
    initAsync: false, // ready before the first render
    interpolation: { prefix: '{', suffix: '}', escapeValue: false }, // React escapes
    react: { useSuspense: false },
  })
  return instance
}
