// Starts the built server on a free port for the tests, and waits until it answers.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'

const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })

export async function serveBuilt({ env = {} } = {}) {
  const entry = new URL('../.output/server/index.mjs', import.meta.url)
  if (!existsSync(entry)) throw new Error('.output/ is missing: the server tests run against the build. Run `pnpm run build` first.')
  const port = await freePort()
  const child = spawn(process.execPath, [entry.pathname], { env: { ...process.env, ...env, PORT: String(port), NUXT_TELEMETRY_DISABLED: '1' }, stdio: 'pipe' })
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/vue-ssr/build-report.json`)).ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  return { port, output: () => output, close: () => new Promise((resolve) => (child.once('exit', resolve), child.kill())) }
}
