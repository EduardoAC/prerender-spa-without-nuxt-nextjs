import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'
import { mockApi } from './scripts/mock-api.ts'
import { versionedEntry } from './scripts/versioned-entry.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const VARIANT = 'vue-spa'

/** Serves the mock API from fixtures/ in `vite dev`. */
const devApi = (): Plugin => ({
  name: 'acme-dev-api',
  configureServer(server) {
    server.middlewares.use(mockApi(fileURLToPath(new URL('./fixtures', import.meta.url))))
  },
})

export default defineConfig({
  base: `/${VARIANT}/`,
  plugins: [vue(), devApi(), versionedEntry({ variant: VARIANT, version: pkg.version })],
  define: {
    __ACME_VARIANT__: JSON.stringify(VARIANT),
    __ACME_ENTRY__: JSON.stringify('spa'),
    __APP_VERSION__: JSON.stringify(pkg.version),
    // vue-i18n build flags: Composition API only (legacy: false), no <i18n-t>
    // component or v-t directive, no production devtools. The message compiler
    // stays, because the messages arrive as JSON at runtime, not precompiled.
    __VUE_I18N_FULL_INSTALL__: 'false',
    __VUE_I18N_LEGACY_API__: 'false',
    __INTLIFY_PROD_DEVTOOLS__: 'false',
    __INTLIFY_DROP_MESSAGE_COMPILER__: 'false',
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'styled-system': fileURLToPath(new URL('./styled-system', import.meta.url)),
    },
  },
  server: { port: 5173 },
})
