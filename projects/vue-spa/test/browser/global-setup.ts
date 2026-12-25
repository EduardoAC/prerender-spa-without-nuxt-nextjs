import { existsSync } from 'node:fs'
import type { TestProject } from 'vitest/node'
// @ts-expect-error plain JS helper without types
import { startPreview } from '../../scripts/preview.mjs'

declare module 'vitest' {
  export interface ProvidedContext {
    previewPort: number
    version: string
  }
}

export default async function setup(project: TestProject) {
  if (!existsSync(new URL('../../dist/index.html', import.meta.url))) {
    throw new Error('dist/ is missing: browser tests run against the built output. Run `pnpm run build` first.')
  }
  const preview = await startPreview({ port: 0, latencyMs: 20, quiet: true })
  project.provide('previewPort', preview.port)
  project.provide('version', preview.version)
  return () => preview.close()
}
