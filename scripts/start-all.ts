#!/usr/bin/env node
// `pnpm start`: build what's needed and run the whole demo on
// http://localhost:8080.
//
//  1. Build the static variants and the showcase (skip with --no-build).
//  2. Build and start the SSR servers: Nuxt on 3001, Next.js on 3002.
//  3. Start the edge server on 8080. It serves the showcase at /, the static
//     variants under their prefixes (through the CloudFront Function), proxies
//     the SSR prefixes, and serves the mock API. With a certificate in
//     projects/edge/.certs (pnpm run setup:domains), it also serves HTTPS on
//     443 (or 8443), for the production host names.
//  4. Start the lab on 8090: it loads checkouts in its own Chromium with the
//     CPU slowed down, for the showcase's filmstrips.
//
// Projects that don't exist yet are skipped, so every commit stays runnable.
import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const build = !process.argv.includes('--no-build')
const exists = (name: string): boolean => existsSync(join(root, 'projects', name, 'package.json'))

const EDGE_PORT = 8080
const servers = [
  { name: 'vue-ssr', port: 3001, script: 'start' },
  { name: 'react-ssr', port: 3002, script: 'start' },
  { name: 'edge', port: EDGE_PORT, script: 'start' },
  { name: 'showcase', port: 8090, script: 'lab' },
]
const builds = ['vue-spa', 'vue-ssg', 'react-spa', 'react-ssg', 'vue-ssr', 'react-ssr', 'showcase']

if (build) {
  for (const name of builds.filter(exists)) {
    console.log(`\n▶ building ${name}`)
    const result = spawnSync('pnpm', ['--dir', `projects/${name}`, 'run', 'build'], { cwd: root, stdio: 'inherit' })
    if (result.status !== 0) {
      console.error(`✗ build failed for ${name}`)
      process.exit(result.status ?? 1)
    }
  }
}

const children: ChildProcess[] = []
const colours = ['\x1b[36m', '\x1b[35m', '\x1b[33m', '\x1b[32m']
for (const [index, server] of servers.filter((s) => exists(s.name)).entries()) {
  const child = spawn('pnpm', ['--dir', `projects/${server.name}`, 'run', server.script], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(server.port),
      // SSR servers fetch their data through the edge server, which applies the
      // (smaller) server-to-API latency of the active network profile.
      API_BASE: `http://127.0.0.1:${EDGE_PORT}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const prefix = `${colours[index % colours.length]}[${server.name}]\x1b[0m `
  const pipe = (stream: Readable, out: NodeJS.WriteStream) =>
    stream.on('data', (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n')) if (line.trim()) out.write(`${prefix}${line}\n`)
    })
  pipe(child.stdout, process.stdout)
  pipe(child.stderr, process.stderr)
  child.on('exit', (code) => {
    console.log(`${prefix}exited with code ${code}`)
    if (server.name === 'edge') shutdown(code ?? 0)
  })
  children.push(child)
}

if (!children.length) {
  console.log('Nothing to start yet: no projects exist.')
  process.exit(0)
}

setTimeout(() => {
  const https = existsSync(join(root, 'projects/edge/.certs/cert.pem'))
    ? '  With HTTPS: https://localhost (or :8443, the edge log says which), variants on https://checkout.prerender-pay.{tld}/{variant}/{page}\n'
    : '  Production host names over HTTPS: pnpm run setup:domains\n'
  console.log(`\n  Demo running → http://localhost:${EDGE_PORT}\n  (variants load from http://{market}.localhost:${EDGE_PORT}/{variant}/{page}?locale=…)\n${https}  Lab (CPU throttling, filmstrips) → http://localhost:8090, driven from the showcase\n  Press Ctrl+C to stop.\n`)
}, 1500)

let stopping = false
function shutdown(code = 0): void {
  if (stopping) return
  stopping = true
  for (const child of children) if (child.exitCode === null) child.kill('SIGTERM')
  setTimeout(() => process.exit(code), 500)
}
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))
