// The checkout's copy: src/translations/{locale}.json, one file per locale in
// markets.json (synced from the repo's contract/ and checked by
// scripts/check-i18n.ts). The files are part of the source, so the text always
// comes from the same build as the code that renders it.
//
// import.meta.glob turns each file into its own lazy chunk, so a page
// downloads its own locale only, as a hashed file the CDN can cache for good.
// The start-up chain requests it in the same parallel group as the player and
// eligibility calls (chain.ts, step 4). i18next gets the messages as they are
// ("add on init", with `resources`), so no backend plugin is needed.
import type { Messages } from '@/services/i18n'

const loaders = import.meta.glob<Messages>('../translations/*.json', { import: 'default' })

export async function loadTranslations(locale: string): Promise<Messages> {
  const load = loaders[`../translations/${locale}.json`]
  if (!load) throw new Error(`No translations for ${locale}`)
  return load()
}
