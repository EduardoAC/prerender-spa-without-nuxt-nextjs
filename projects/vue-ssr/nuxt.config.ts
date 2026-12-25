// Nuxt 4 SSR variant of the same checkout. The components in src/components
// and the theme are synced copies of the Vue SPA's (scripts/check-sync.ts).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clientOnlyStubs } from './scripts/client-only-stubs'
import markets from './src/contract/markets.json' with { type: 'json' }

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const VARIANT = 'vue-ssr'
const startedAt = Date.now()
// Every locale the markets offer, in markets.json order; the first market's first locale is the page model's default.
const LOCALES = [...new Set(Object.values(markets.markets).flatMap((market) => market.locales))]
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
  modules: ['@nuxtjs/i18n'],
  // @nuxtjs/i18n, the standard Nuxt module for vue-i18n, with its defaults
  // for loading messages. The translation files are i18n/locales/{locale}.json,
  // the module's own location (synced from the repo's contract/translations).
  // The page model, not the module, picks the locale: it comes from the query
  // string, so there are no locale routes, no browser detection and no cookie
  // (plugins/01.checkout.ts sets it). The server renders with the locale's
  // messages; the browser loads the same locale once, before hydration, from
  // the module's hashed /_i18n/{hash}/{locale}/messages.json route.
  i18n: {
    strategy: 'no_prefix',
    detectBrowserLanguage: false,
    defaultLocale: LOCALES[0],
    locales: LOCALES.map((code) => ({ code, language: code, file: `${code}.json` })),
    // Composition API only, no global <i18n-t> component. The message compiler
    // stays (the module's default): the messages route serves source strings.
    bundle: { compositionOnly: true, fullInstall: false },
  },

  devtools: { enabled: false },
  telemetry: false,
  app: {
    baseURL: `/${VARIANT}/`,
    head: {
      title: 'Prerender Pay checkout',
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
      __PRERENDER_PAY_VARIANT__: JSON.stringify(VARIANT),
      __PRERENDER_PAY_ENTRY__: JSON.stringify('ssr'),
      __APP_VERSION__: JSON.stringify(pkg.version),
      // The i18n module sets the other vue-i18n build flags (see `i18n.bundle`).
      __INTLIFY_PROD_DEVTOOLS__: 'false',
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
