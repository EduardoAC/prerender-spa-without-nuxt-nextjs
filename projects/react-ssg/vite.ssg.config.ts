// The prerender path: a separate Vite config, so the SPA build is untouched.
// scripts/prerender.ts builds it twice: for the browser (src/ssg/entry-client.tsx,
// via index.html) and for Node (src/ssg/entry-server.tsx), then renders every page.
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { clientOnlyStubs } from './scripts/client-only-stubs.ts'
import { alias, defines, devApi, SITE_BASE, VARIANT } from './vite.config.ts'

export default defineConfig({
  // Prerender assets live under their own prefix, so every error names its path.
  base: `${SITE_BASE}${VARIANT}/ssg/`,
  plugins: [react(), clientOnlyStubs(), devApi()],
  define: defines('ssg'),
  resolve: { alias },
  build: { outDir: 'dist/ssg' },
  server: { port: 5178 },
})
