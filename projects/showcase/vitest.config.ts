import { playwright } from '@vitest/browser-playwright'
import type { BrowserCommand } from 'vitest/node'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

/** Evaluate an expression inside a cross-origin frame (the showcase is on another port). */
const frameEval: BrowserCommand<[urlPart: string, expression: string]> = async (context, urlPart, expression) => {
  const frame = context.page.frames().find((candidate) => candidate.url().startsWith(urlPart))
  if (!frame) throw new Error(`No frame whose URL starts with ${urlPart}`)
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
          extends: true,
          test: { name: 'dist', include: ['test/dist/**/*.test.ts'], environment: 'node' },
        },
        {
          // Browser mode against the BUILT showcase (dist/), served by a fake edge
          // whose checkouts speak the real protocol (test/browser/fake-edge.mjs).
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
