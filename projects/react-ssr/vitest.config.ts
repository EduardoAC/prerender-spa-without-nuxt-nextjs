import { fileURLToPath } from 'node:url'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import type { BrowserCommand } from 'vitest/node'

/** Evaluate an expression inside the cross-origin checkout frame (see vue-ssg). */
const frameEval: BrowserCommand<[urlPart: string, expression: string]> = async (context, urlPart, expression) => {
  const frame = context.page.frames().find((candidate) => candidate.url().includes(urlPart))
  if (!frame) throw new Error(`No frame whose URL contains ${urlPart}`)
  return frame.evaluate(expression)
}

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __ACME_VARIANT__: '"react-ssr"', __ACME_ENTRY__: '"ssr"', __APP_VERSION__: '"1.2.0"' },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' } },
      // The built app (.next/): run `pnpm run build` first.
      { extends: true, test: { name: 'server', include: ['test/server/**/*.test.ts'], environment: 'node', testTimeout: 20_000, hookTimeout: 30_000 } },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['test/browser/**/*.test.ts'],
          globalSetup: ['test/browser/global-setup.ts'],
          testTimeout: 30_000,
          hookTimeout: 30_000,
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }], commands: { frameEval } },
        },
      },
    ],
  },
})
