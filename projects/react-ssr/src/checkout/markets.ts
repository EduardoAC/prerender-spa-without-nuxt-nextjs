// markets.json, typed. Its own module so client code (the view model) can read
// it without importing the server-side loader (load.ts), which imports the
// translations and is server-only.
import markets from '@/contract/markets.json'
import type { MarketsConfig } from '@/contract/page-model'

export const MARKETS = markets as MarketsConfig
