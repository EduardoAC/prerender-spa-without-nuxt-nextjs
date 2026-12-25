// Nuxt 4 SSR variant of the same checkout. The components in src/components
// and the theme are synced copies of the Vue SPA's (scripts/check-sync.ts).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clientOnlyStubs } from './scripts/client-only-stubs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const VARIANT = 'vue-ssr'
const startedAt = Date.now()
const dirBytes = (dir: string): number =>
  readdirSync(dir).reduce((total, name) => {
    const path = join(dir, name)
    return total + (statSync(path).isDirectory() ? dirBytes(path) : statSync(path).size)
  }, 0)

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  srcDir: 'src/',
  // Components are imported explicitly, exactly as in the SPA.
  components: false,
  devtools: { enabled: false },
  telemetry: false,
  app: {
    baseURL: `/${VARIANT}/`,
    head: {
      title: 'Acme Pay checkout',
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
        { name: 'author', content: 'Eduardo Aparicio Cardenes' },
      ],
    },
  },
  css: ['~/assets/index.css'],
  postcss: { plugins: { '@pandacss/dev/postcss': {} } },
  alias: { 'styled-system': fileURLToPath(new URL('./styled-system', import.meta.url)) },
  vite: {
    plugins: [clientOnlyStubs()],
    define: {
      __ACME_VARIANT__: JSON.stringify(VARIANT),
      __ACME_ENTRY__: JSON.stringify('ssr'),
      __APP_VERSION__: JSON.stringify(pkg.version),
      // vue-i18n build flags, as in the Vue SPA: Composition API only, no <i18n-t>
      // component, no production devtools, message compiler kept (JSON at runtime).
      __VUE_I18N_FULL_INSTALL__: 'false',
      __VUE_I18N_LEGACY_API__: 'false',
      __INTLIFY_PROD_DEVTOOLS__: 'false',
      __INTLIFY_DROP_MESSAGE_COMPILER__: 'false',
    },
  },
  nitro: {
    // The mock API's fixtures, bundled into the server for standalone runs.
    serverAssets: [{ baseName: 'fixtures', dir: fileURLToPath(new URL('./fixtures', import.meta.url)) }],
    hooks: {
      compiled(nitro) {
        const report = {
          variant: VARIANT,
          version: pkg.version,
          strategy: 'ssr',
          // Nothing is prerendered: every page is rendered per request.
          pages: 0,
          buildMs: Date.now() - startedAt,
          distBytes: dirBytes(nitro.options.output.dir),
          builtAt: new Date().toISOString(),
        }
        // Next to nitro.json; served by server/routes/build-report.json.get.ts (the public
        // asset list is already bundled by the time this hook runs).
        writeFileSync(join(nitro.options.output.dir, 'build-report.json'), `${JSON.stringify(report, null, 2)}\n`)
      },
    },
  },
  // nodeTsConfig: `nuxt typecheck` also checks the Node scripts (scripts/*.ts), which Node runs directly.
  typescript: { typeCheck: false, strict: true, nodeTsConfig: { include: ['../scripts/*.ts'] } },
})
