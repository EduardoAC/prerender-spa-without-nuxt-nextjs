import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import VueI18nPlugin from '@intlify/unplugin-vue-i18n/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'
import { mockApi } from './scripts/mock-api.ts'
import { versionedEntry } from './scripts/versioned-entry.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const VARIANT = 'vue-spa'
/** The site's path on its host: `/` locally and in AWS, `/{repo}/` for the GitHub Pages build (scripts/build-pages.ts). */
const SITE_BASE = `/${(process.env.SITE_BASE ?? '').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/')

/** Serves the mock API from fixtures/ in `vite dev`. */
const devApi = (): Plugin => ({
  name: 'prerender-pay-dev-api',
  configureServer(server) {
    server.middlewares.use(mockApi(fileURLToPath(new URL('./fixtures', import.meta.url))))
  },
})

/**
 * vue-i18n's recommended build setup: the translation files are precompiled
 * into syntax trees, so the runtime-only vue-i18n build ships without its
 * message compiler; Composition API only (legacy: false), no global <i18n-t>
 * component or v-t directive.
 */
const i18n = () =>
  VueI18nPlugin({
    include: [fileURLToPath(new URL('./src/translations/**', import.meta.url))],
    runtimeOnly: true,
    compositionOnly: true,
    fullInstall: false,
    dropMessageCompiler: true,
    strictMessage: true,
  })

export default defineConfig({
  base: `${SITE_BASE}${VARIANT}/`,
  plugins: [vue(), i18n(), devApi(), versionedEntry({ variant: VARIANT, version: pkg.version })],
  define: {
    __PRERENDER_PAY_VARIANT__: JSON.stringify(VARIANT),
    __PRERENDER_PAY_ENTRY__: JSON.stringify('spa'),
    __APP_VERSION__: JSON.stringify(pkg.version),
    // The i18n plugin sets the other vue-i18n flags; it names this one
    // __VUE_I18N_PROD_DEVTOOLS__, which vue-i18n doesn't read.
    __INTLIFY_PROD_DEVTOOLS__: 'false',
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'styled-system': fileURLToPath(new URL('./styled-system', import.meta.url)),
    },
  },
  server: { port: 5173 },
})
