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

const src = fileURLToPath(new URL('./src', import.meta.url))

export default defineConfig({
  resolve: { alias: { '~': src, '@': src } },
  define: { __PRERENDER_PAY_VARIANT__: '"vue-ssr"', __PRERENDER_PAY_ENTRY__: '"ssr"', __APP_VERSION__: '"1.2.0"' },
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' } },
      // The built server (.output/): run `pnpm run build` first.
      { extends: true, test: { name: 'server', include: ['test/server/**/*.test.ts'], environment: 'node', testTimeout: 20_000, hookTimeout: 20_000 } },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['test/browser/**/*.test.ts'],
          globalSetup: ['test/browser/global-setup.ts'],
          testTimeout: 30_000,
          browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }], commands: { frameEval, consoleMessages } },
        },
      },
    ],
  },
})
