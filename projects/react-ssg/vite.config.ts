// The SPA path of this project: the unchanged SPA in src/spa, built as the
// fallback entry at /react-ssg/index-v{version}.html. The edge serves it for
// any combination that isn't prerendered (any other page path), and for `?entry=spa`.
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { mockApi } from './scripts/mock-api.ts'
import { finishSpaBuild } from './scripts/post-build.ts'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
export const VARIANT = 'react-ssg'
/** The site's path on its host: `/` locally and in AWS, `/{repo}/` for the GitHub Pages build (scripts/build-pages.ts). */
export const SITE_BASE = `/${(process.env.SITE_BASE ?? '').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/')
export const VERSION = pkg.version

export const devApi = (): Plugin => ({
  name: 'prerender-pay-dev-api',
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
  __PRERENDER_PAY_VARIANT__: JSON.stringify(VARIANT),
  __PRERENDER_PAY_ENTRY__: JSON.stringify(entry),
  __APP_VERSION__: JSON.stringify(pkg.version),
})

export default defineConfig({
  base: `${SITE_BASE}${VARIANT}/`,
  plugins: [
    react(),
    devApi(),
    {
      name: 'prerender-pay-spa-entry',
      apply: 'build',
      closeBundle: () => finishSpaBuild({ outDir: fileURLToPath(new URL('./dist', import.meta.url)), version: pkg.version }),
    },
  ],
  define: defines('spa'),
  resolve: { alias },
  build: { rollupOptions: { input: fileURLToPath(new URL('./spa.html', import.meta.url)) } },
  server: { port: 5177 },
})
