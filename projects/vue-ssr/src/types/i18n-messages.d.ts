// Typed keys for vue-i18n: every locale has the reference locale's keys
// (scripts/check-i18n.ts), so its file is the message schema, as in the Vue
// SPA's src/i18n.ts. It gives t() key completion and types the messages.
// @nuxtjs/i18n's experimental.typedOptionsAndMessages would generate the same
// thing, but only while `nuxt dev` runs, so builds and CI wouldn't have it.
import type reference from '../../i18n/locales/en-GR.json'

type MessageSchema = typeof reference

declare module 'vue-i18n' {
  export interface DefineLocaleMessage extends MessageSchema {}
}

export {}
