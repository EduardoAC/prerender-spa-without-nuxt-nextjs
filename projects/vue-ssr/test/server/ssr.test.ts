// The built Nuxt server, over HTTP, with the Host header the edge forwards.
import { request } from 'node:http'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { serveBuilt } from '../../scripts/serve-for-tests.mjs'

let server: Awaited<ReturnType<typeof serveBuilt>>
beforeAll(async () => {
  server = await serveBuilt()
})
afterAll(() => server.close())

const get = (host: string, path: string) =>
  new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((resolve, reject) => {
    request({ host: '127.0.0.1', port: server.port, path, headers: { host } }, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }))
    })
      .on('error', reject)
      .end()
  })

describe('server-side rendering', () => {
  test('the form is rendered on the server with live data', async () => {
    const { status, body } = await get('pl.localhost', '/vue-ssr/index-v1.2.0.html?locale=pl-PL&page=deposit')
    expect(status).toBe(200)
    expect(body).toMatch(/<html\s+lang="pl-PL"/)
    expect(body).toContain('name="author" content="Eduardo Aparicio Cardenes"')
    expect(body).toContain('data-testid="form-instant-transfer"')
    expect(body).toContain('Jan Nowak')
    expect(body).toContain('data-testid="player-card" data-state="live"')
    expect(body).not.toContain('data-testid="skeleton"')
  })

  test('Server-Timing reports the render and API time', async () => {
    const { headers } = await get('br.localhost', '/vue-ssr/index-v1.2.0.html?locale=pt-BR&page=deposit')
    expect(headers['server-timing']).toMatch(/^render;dur=[\d.]+, api;dur=[\d.]+$/)
  })

  test('the real session decides the bank account: empty only for a player without one', async () => {
    expect((await get('ro.localhost', '/vue-ssr/index-v1.2.0.html?locale=ro-RO&page=withdrawal')).body).toContain('data-testid="bank-account" data-state="none"')
    expect((await get('pl.localhost', '/vue-ssr/index-v1.2.0.html?locale=pl-PL&page=withdrawal')).body).toContain('data-testid="bank-account" data-state="saved"')
  })

  test('URL settings are applied on the server', async () => {
    const { body } = await get('gr.localhost', '/vue-ssr/index-v1.2.0.html?locale=en-GR&page=deposit&method=bank-transfer&theme=dark')
    expect(body).toMatch(/<html\s+lang="en-GR" class="dark"/)
    expect(body).toContain('data-testid="form-bank-transfer"')
  })

  test('an invalid combination renders the market defaults, not an error', async () => {
    const { status, body } = await get('ro.localhost', '/vue-ssr/index-v1.2.0.html?locale=pl-PL&page=deposit')
    expect(status).toBe(200)
    expect(body).toMatch(/<html\s+lang="ro-RO"/)
  })

  test('the build report is served', async () => {
    const report = JSON.parse((await get('localhost', '/vue-ssr/build-report.json')).body)
    expect(report).toMatchObject({ variant: 'vue-ssr', strategy: 'ssr', version: '1.2.0' })
  })
})
