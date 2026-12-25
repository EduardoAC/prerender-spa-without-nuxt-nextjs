import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { head } from './scripts/head.ts'

/** The site's path on its host: `/` locally and in AWS, `/{repo}/` for the GitHub Pages build (scripts/build-pages.ts). */
const SITE_BASE = `/${(process.env.SITE_BASE ?? '').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/')

// Served by the edge server at / (projects/edge/edge.config.json). In `vite dev`
// the iframes and the control API go to the edge on :8080, which must be running.
export default defineConfig({
  base: SITE_BASE,
  plugins: [react(), head()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'styled-system': fileURLToPath(new URL('./styled-system', import.meta.url)),
    },
  },
  server: { port: 5180, proxy: { '/__edge': 'http://localhost:8080' } },
})
