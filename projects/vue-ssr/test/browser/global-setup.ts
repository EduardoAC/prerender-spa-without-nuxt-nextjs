import type { TestProject } from 'vitest/node'
import { serveBuilt } from '../../scripts/serve-for-tests.mjs'

declare module 'vitest' {
  export interface ProvidedContext {
    serverPort: number
  }
}

export default async function setup(project: TestProject) {
  const server = await serveBuilt()
  project.provide('serverPort', server.port)
  return () => server.close()
}
