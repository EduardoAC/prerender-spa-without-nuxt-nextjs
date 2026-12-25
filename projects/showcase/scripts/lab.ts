#!/usr/bin/env node
// The lab: loads one checkout at a time in its own Playwright Chromium, with
// the CPU slowed down through the Chrome DevTools Protocol (a web page can't
// do that), and films it with the CDP screencast. The showcase drives it.
//
//   pnpm run lab          (pnpm start at the repo root starts it too)
//
// It listens on 127.0.0.1:8090, answers only pages on localhost, and only
// loads known variants' pages on the edge. Latency and bandwidth come from the
// edge, as for every other run: the lab sets the edge session first.
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type Browser, chromium } from 'playwright'
import type { MetricsMessage } from '../src/contract/metrics.ts'
import { allowedOrigin, type LabRequest, type MarketsFile, parseLabRequest } from './lab-core.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const markets: MarketsFile = JSON.parse(readFileSync(join(here, '../src/contract/markets.json'), 'utf8'))
const PORT = Number(process.env.LAB_PORT ?? process.env.PORT ?? 8090)
const EDGE = new URL(process.env.EDGE_URL ?? 'http://localhost:8080')
const VERSION = '1.2.0'
const TIMEOUT_MS = 60_000
/** Keep filming this long after Ready, so the strip shows the settled page. */
const TAIL_MS = 300

let browser: Promise<Browser> | null = null
let launchError: string | null = null
const getBrowser = (): Promise<Browser> => {
  browser ??= chromium.launch().catch((error: Error) => {
    browser = null
    launchError = `${error.message.split('\n')[0]} (install it once: pnpm -C projects/showcase exec playwright install chromium)`
    throw new Error(launchError)
  })
  return browser
}
let busy = false

function pageUrl(request: LabRequest, runId: string): string {
  const target = new URL(`/${request.variant}/v${VERSION}/${request.page.journey}`, EDGE)
  target.hostname = `${request.page.market}.${EDGE.hostname}`
  target.search = new URLSearchParams({ locale: request.page.locale, run: runId, ...(request.startup === 'default' ? {} : { startup: request.startup }) }).toString()
  return target.toString()
}

async function run(request: LabRequest) {
  const edgeSession = await fetch(new URL('/__edge/session', EDGE), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request.session) }).catch(() => null)
  if (!edgeSession?.ok) throw new Error(`The edge isn't answering at ${EDGE.origin}. Start the demo with pnpm start.`)
  const b = await getBrowser()
  // A phone-sized viewport, and a fresh context, so the cache is empty.
  const context = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 })
  try {
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    if (request.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: request.cpu })
    const frames: Array<{ wall: number; src: string }> = []
    cdp.on('Page.screencastFrame', (frame) => {
      // metadata.timestamp is wall-clock seconds; matched to the navigation below.
      frames.push({ wall: (frame.metadata.timestamp ?? Date.now() / 1000) * 1000, src: `data:image/jpeg;base64,${frame.data}` })
      cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {})
    })
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, maxWidth: 206, maxHeight: 458, everyNthFrame: 1 })
    const runId = `lab-${request.variant}-${Date.now().toString(36)}`
    await page.goto(pageUrl(request, runId), { waitUntil: 'domcontentloaded', timeout: TIMEOUT_MS })
    const handle = await page.waitForFunction(
      () => ((window as unknown as { __prerenderPayMessages?: { type: string }[] }).__prerenderPayMessages ?? []).find((m) => m.type === 'prerender-pay:metrics'),
      null,
      { timeout: TIMEOUT_MS },
    )
    const message = (await handle.jsonValue()) as MetricsMessage
    await page.waitForTimeout(TAIL_MS)
    await cdp.send('Page.stopScreencast')
    const timeOrigin = await page.evaluate(() => performance.timeOrigin)
    // Frames from before the navigation (the blank tab) start the strip at 0.
    const timed = frames.map((f) => ({ t: Math.round(f.wall - timeOrigin), src: f.src }))
    const before = timed.filter((f) => f.t < 0).at(-1)
    const strip = [...(before ? [{ ...before, t: 0 }] : []), ...timed.filter((f) => f.t >= 0)]
    return { variant: request.variant, metrics: message.metrics, frames: strip, cpu: request.cpu, chromium: b.version() }
  } finally {
    await context.close()
  }
}

const send = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    let body = ''
    req.on('data', (chunk: Buffer) => {
      body += chunk
      if (body.length > 64 * 1024) reject(new Error('body too large'))
    })
    req.on('end', () => resolve(body))
    req.on('error', reject)
  })

const server = createServer(async (req, res) => {
  const origin = req.headers.origin
  if (origin !== undefined && !allowedOrigin(origin)) return send(res, 403, { error: 'The lab answers pages on localhost only.' })
  if (origin) {
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('vary', 'origin')
    res.setHeader('access-control-allow-headers', 'content-type')
    res.setHeader('access-control-allow-methods', 'GET, POST')
  }
  const path = new URL(req.url ?? '/', 'http://localhost').pathname
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }
  if (path === '/lab/health') {
    try {
      const b = await getBrowser()
      return send(res, 200, { ok: true, chromium: b.version() })
    } catch {
      return send(res, 200, { ok: false, chromium: null, error: launchError })
    }
  }
  if (path === '/lab/run' && req.method === 'POST') {
    if (busy) return send(res, 409, { error: 'The lab is already running a checkout. Runs go one at a time.' })
    let request: LabRequest
    try {
      request = parseLabRequest(JSON.parse(await readBody(req)), markets)
    } catch (error) {
      return send(res, 400, { error: (error as Error).message })
    }
    busy = true
    try {
      const result = await run(request)
      console.log(`[lab] ${request.variant} ${request.page.market}/${request.page.locale}/${request.page.journey} CPU ${request.cpu}×: LCP ${Math.round(result.metrics.lcp ?? 0)} ms, Ready ${Math.round(result.metrics.ready)} ms, ${result.frames.length} frames`)
      return send(res, 200, result)
    } catch (error) {
      return send(res, 500, { error: (error as Error).message.split('\n')[0] })
    } finally {
      busy = false
    }
  }
  return send(res, 404, { error: 'unknown lab endpoint' })
})

server.listen(PORT, '127.0.0.1', () => console.log(`[lab] listening on http://localhost:${PORT} (CPU throttling and filmstrips for the showcase), edge ${EDGE.origin}`))
const close = async () => {
  server.close()
  await (await browser?.catch(() => null))?.close()
  process.exit(0)
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
