// Starts the built app (scripts/start.ts) on a free port for the tests, and waits until it answers.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'

export interface BuiltServer {
  port: number
  output(): string
  close(): Promise<void>
}

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })

export async function serveBuilt({ env = {} }: { env?: Record<string, string> } = {}): Promise<BuiltServer> {
  if (!existsSync(new URL('../.next/BUILD_ID', import.meta.url))) throw new Error('.next/ is missing: the server tests run against the build. Run `pnpm run build` first.')
  const port = await freePort()
  const cwd = fileURLToPath(new URL('..', import.meta.url))
  const child = spawn(process.execPath, ['scripts/start.ts'], { cwd, env: { ...process.env, API_BASE: '', ...env, PORT: String(port) }, stdio: 'pipe' })
  let output = ''
  child.stdout.on('data', (chunk: Buffer) => (output += chunk))
  child.stderr.on('data', (chunk: Buffer) => (output += chunk))
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/react-ssr/build-report.json`)).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  return { port, output: () => output, close: () => new Promise<void>((resolve) => (child.once('exit', () => resolve()), child.kill())) }
}
