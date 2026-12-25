// vue-i18n for the checkout: the translation files, how a page loads its
// locale, and the factory for one vue-i18n instance.
//
// The copy lives in src/translations/{locale}.json, one file per locale in
// markets.json (synced from the repo's contract/ and checked by
// scripts/check-i18n.ts). The files are part of the source, so the text always
// comes from the same build as the code that renders it. At build time
// @intlify/unplugin-vue-i18n precompiles every message into a syntax tree
// (vite.config.ts), so the runtime-only vue-i18n build, which has no message
// compiler, can render it.
//
// import.meta.glob turns each file into its own lazy chunk, so a page
// downloads its own locale only, as a hashed file the CDN can cache for good.
// The start-up chain requests it in the same parallel group as the player and
// eligibility calls (startup/chain.ts, step 4).
import { createI18n, type DefineLocaleMessage } from 'vue-i18n'
import type reference from './translations/en-GR.json'

// Typed keys: every locale has the reference locale's keys
// (scripts/check-i18n.ts), so its file is the schema. With this, `t()` in
// every component accepts only keys that exist, and a typo fails the type-check.
type MessageSchema = typeof reference
declare module 'vue-i18n' {
  export interface DefineLocaleMessage extends MessageSchema {}
}

/** One locale's messages as vue-i18n receives them: precompiled from src/translations/{locale}.json. */
export type LocaleMessages = DefineLocaleMessage

const loaders = import.meta.glob<LocaleMessages>('./translations/*.json', { import: 'default' })

/** The locale's translations chunk. */
export async function loadTranslations(locale: string): Promise<LocaleMessages> {
  const load = loaders[`./translations/${locale}.json`]
  if (!load) throw new Error(`No translations for ${locale}`)
  return load()
}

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
export function createI18nFor(locale: string, messages: LocaleMessages) {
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
