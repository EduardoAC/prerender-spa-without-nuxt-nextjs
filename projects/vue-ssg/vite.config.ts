// The SPA path of this project: the unchanged SPA in src/spa, built as the
// fallback entry at /vue-ssg/index-v{version}.html. The edge serves it for any
// combination that isn't prerendered, and for `?entry=spa`.
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'
import { mockApi } from './scripts/mock-api.ts'
import { finishSpaBuild } from './scripts/post-build.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
export const VARIANT = 'vue-ssg'

export const devApi = (): Plugin => ({
  name: 'acme-dev-api',
  configureServer(server) {
    server.middlewares.use(mockApi(fileURLToPath(new URL('./fixtures', import.meta.url))))
  },
})

export const alias = {
  // The SPA's own `@/` imports resolve inside its unchanged copy.
  '@': fileURLToPath(new URL('./src/spa', import.meta.url)),
  'styled-system': fileURLToPath(new URL('./styled-system', import.meta.url)),
}

export const defines = (entry: 'spa' | 'ssg') => ({
  __ACME_VARIANT__: JSON.stringify(VARIANT),
  __ACME_ENTRY__: JSON.stringify(entry),
  __APP_VERSION__: JSON.stringify(pkg.version),
  // vue-i18n build flags: Composition API only (legacy: false), no <i18n-t>
  // component or v-t directive, no production devtools. The message compiler
  // stays, because the messages arrive as JSON at runtime, not precompiled.
  __VUE_I18N_FULL_INSTALL__: 'false',
  __VUE_I18N_LEGACY_API__: 'false',
  __INTLIFY_PROD_DEVTOOLS__: 'false',
  __INTLIFY_DROP_MESSAGE_COMPILER__: 'false',
})

export default defineConfig({
  base: `/${VARIANT}/`,
  plugins: [
    vue(),
    devApi(),
    {
      name: 'acme-spa-entry',
      apply: 'build',
      closeBundle: () => finishSpaBuild({ outDir: fileURLToPath(new URL('./dist', import.meta.url)), version: pkg.version }),
    },
  ],
  define: defines('spa'),
  resolve: { alias },
  build: { rollupOptions: { input: fileURLToPath(new URL('./spa.html', import.meta.url)) } },
  server: { port: 5174 },
})
