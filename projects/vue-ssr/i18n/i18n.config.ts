// vue-i18n options for @nuxtjs/i18n: the same as the Vue SPA's createI18nFor
// (src/services/i18n.ts). The locale is resolved by the page model, so there
// is no fallback locale, and a fallback warning would only repeat the
// missing-key one.
export default defineI18nConfig(() => ({
  legacy: false,
  fallbackLocale: false,
  fallbackWarn: false,
}))
