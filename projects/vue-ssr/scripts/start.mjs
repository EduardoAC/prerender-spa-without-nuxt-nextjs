#!/usr/bin/env node
// Starts the built Nuxt server (.output/) on PORT, 3001 by default.
//   API_BASE=http://127.0.0.1:8080 npm start   → server-side calls go to the edge's mock API
//   npm start                                  → server-side calls use this project's own mock routes
import { existsSync } from 'node:fs'

const entry = new URL('../.output/server/index.mjs', import.meta.url)
if (!existsSync(entry)) {
  console.error('.output/ is missing: run `npm run build` first.')
  process.exit(1)
}
process.env.PORT ??= '3001'
process.env.NUXT_TELEMETRY_DISABLED = '1'
await import(entry.href)
