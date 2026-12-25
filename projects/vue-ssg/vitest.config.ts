import { playwright } from '@vitest/browser-playwright'
import { defineConfig, mergeConfig } from 'vitest/config'
import type { BrowserCommand } from 'vitest/node'
import ssgConfig from './vite.ssg.config.ts'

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
  ssgConfig,
  defineConfig({
    test: {
      projects: [
        { extends: true, test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' } },
        // The prerendered output itself: run `pnpm run build` first.
        { extends: true, test: { name: 'dist', include: ['test/dist/**/*.test.ts'], environment: 'node' } },
        {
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
