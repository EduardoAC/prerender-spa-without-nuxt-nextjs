import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { mockApi } from './scripts/mock-api.mjs'
import { versionedEntry } from './scripts/versioned-entry.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const VARIANT = 'react-spa'

/** Serves the mock API from fixtures/ in `vite dev`. */
const devApi = (): Plugin => ({
  name: 'acme-dev-api',
  configureServer(server) {
    server.middlewares.use(mockApi(fileURLToPath(new URL('./fixtures', import.meta.url))))
  },
})

export default defineConfig({
  base: `/${VARIANT}/`,
  plugins: [react(), devApi(), versionedEntry({ variant: VARIANT, version: pkg.version })],
  define: {
    __ACME_VARIANT__: JSON.stringify(VARIANT),
    __ACME_ENTRY__: JSON.stringify('spa'),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'styled-system': fileURLToPath(new URL('./styled-system', import.meta.url)),
    },
  },
  server: { port: 5176 },
})
