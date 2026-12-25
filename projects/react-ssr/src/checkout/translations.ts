// Server side: the checkout's copy for one locale, from
// src/translations/{locale}.json (synced from the repo's contract/ and checked
// by scripts/check-i18n.ts). The files are part of the app, so the server
// imports them: no network, the same text as the build. The page passes the
// messages to the client checkout in its props, so the browser gets them in
// the RSC payload with the HTML and never requests them.
//
// Server only: Next.js fails the build if a Client Component imports this
// module, so the translation files can't end up in the client bundle by mistake.
import 'server-only'
import markets from '@/contract/markets.json'
import type { Messages } from '@/services/i18n'

const LOCALES = new Set(Object.values(markets.markets).flatMap((market) => market.locales))

export async function loadTranslations(locale: string): Promise<Messages> {
  if (!LOCALES.has(locale)) throw new Error(`No translations for ${locale}`)
  return (await import(`../translations/${locale}.json`)).default as Messages
}
