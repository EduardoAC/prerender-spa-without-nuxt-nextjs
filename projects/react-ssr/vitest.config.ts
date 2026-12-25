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

/** Console messages from every frame of the test page, collected by Playwright (the checkout frame is cross-origin). */
const consoleLog: string[] = []
let listening = false
const consoleMessages: BrowserCommand<[]> = async (context) => {
  if (!listening) {
    context.page.on('console', (message) => consoleLog.push(`${message.type()}: ${message.text()}`))
    listening = true
  }
  return [...consoleLog]
}

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __PRERENDER_PAY_VARIANT__: '"react-ssr"', __PRERENDER_PAY_ENTRY__: '"ssr"', __APP_VERSION__: '"1.2.0"' },
  test: {
    projects: [
      {
        extends: true,
        // Unit tests run the server modules in plain Node, outside React's server
        // environment, so server-only resolves to its no-op file, as Next.js
        // resolves it on the server.
        resolve: { alias: { 'server-only': fileURLToPath(new URL('./node_modules/server-only/empty.js', import.meta.url)) } },
        test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' },
      },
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
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }], commands: { frameEval, consoleMessages } },
        },
      },
    ],
  },
})
