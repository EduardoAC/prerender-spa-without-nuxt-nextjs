import { existsSync } from 'node:fs'
import type { TestProject } from 'vitest/node'
import { startFakeEdge } from './fake-edge.mjs'

declare module 'vitest' {
  export interface ProvidedContext {
    edgePort: number
  }
}

export default async function setup(project: TestProject) {
  if (!existsSync(new URL('../../dist/index.html', import.meta.url))) throw new Error('dist/ is missing: the browser tests run against the build. Run `pnpm run build` first.')
  const edge = await startFakeEdge()
  project.provide('edgePort', edge.port)
  return () => edge.close()
}
