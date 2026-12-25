// The prerender path: a separate Vite config, so the SPA build is untouched.
// vite-ssg renders one page per market × locale × journey from markets.json,
// with build-time stand-ins (src/ssg/stand-ins.ts) and client-only SDK stubs.
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'
import type { ViteSSGOptions } from 'vite-ssg'
import { clientOnlyStubs } from './scripts/client-only-stubs.ts'
import { finishSsgBuild } from './scripts/post-build.ts'
import markets from './src/spa/contract/markets.json' with { type: 'json' }
import { allPageModels, canonicalPath, type MarketsConfig, pageModelFromCanonicalPath } from './src/spa/contract/page-model.ts'
import { alias, defines, devApi, i18n, SITE_BASE, VARIANT } from './vite.config.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const MARKETS = markets as MarketsConfig
const startedAt = Date.now()
const dist = fileURLToPath(new URL('./dist', import.meta.url))

/** Routes are the dimensions: `/{market}/{locale}/{journey}/` for every allowed combination. */
export const prerenderRoutes = () => allPageModels(MARKETS).map((page) => `/${canonicalPath(page).replace(/^ssg\//, '')}`)

const ssgOptions: ViteSSGOptions = {
  entry: 'src/ssg/main.ts',
  dirStyle: 'nested',
  formatting: 'none',
  // No critical-CSS inlining: every variant ships the same CSS, so the comparison stays fair.
  beastiesOptions: false,
  includedRoutes: () => prerenderRoutes(),
  onPageRendered: (route, html) => {
    const page = pageModelFromCanonicalPath(route, MARKETS)
    return page ? html.replace('<html lang="en">', `<html lang="${page.locale}">`) : html
  },
  onFinished: () => {
    const report = finishSsgBuild({ outDir: dist, ssgDir: `${dist}/ssg`, version: pkg.version, variant: VARIANT, startedAt })
    console.log(`[vue-ssg] ${report.pages} pages, ${report.buildMs} ms, JS ${report.jsBytes.spa} B (SPA) vs ${report.jsBytes.ssg} B (prerender entry)`)
  },
}

export default defineConfig({
  // Prerender assets live under their own prefix, so every error names its path.
  base: `${SITE_BASE}${VARIANT}/ssg/`,
  plugins: [vue(), i18n(), clientOnlyStubs(), devApi()],
  define: defines('ssg'),
  resolve: { alias },
  build: { outDir: 'dist/ssg' },
  ssgOptions,
  server: { port: 5175 },
})
