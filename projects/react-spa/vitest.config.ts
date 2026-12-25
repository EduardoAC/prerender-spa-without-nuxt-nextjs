import { playwright } from '@vitest/browser-playwright'
import { defineConfig, mergeConfig } from 'vitest/config'
import type { BrowserCommand } from 'vitest/node'
import viteConfig from './vite.config.ts'

/**
 * Browser command: evaluate an expression inside the embedded checkout frame.
 * The checkout runs on another origin ({market}.localhost), so the test page
 * can't read its DOM; Playwright can, from the server side.
 */
const frameEval: BrowserCommand<[urlPart: string, expression: string]> = async (context, urlPart, expression) => {
  const frame = context.page.frames().find((candidate) => candidate.url().includes(urlPart))
  if (!frame) throw new Error(`No frame whose URL contains ${urlPart}`)
  return frame.evaluate(expression)
}

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        {
          extends: true,
          test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' },
        },
        {
          // Browser mode against the BUILT output (dist/), served by scripts/preview.ts.
          // The test page plays the host: it embeds the checkout in an iframe and
          // answers the handshake, like the showcase does.
          extends: true,
          test: {
            name: 'browser',
            include: ['test/browser/**/*.test.ts'],
            globalSetup: ['test/browser/global-setup.ts'],
            testTimeout: 30_000,
            browser: {
              enabled: true,
              headless: true,
              provider: playwright(),
              instances: [{ browser: 'chromium' }],
              commands: { frameEval },
            },
          },
        },
      ],
    },
  }),
)
