// The edge function in front of dist/: the same rewrite as CloudFront, through
// the preview server.
import { request } from 'node:http'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { startPreview } from '../../scripts/preview.ts'

let preview: { port: number; close(): Promise<void> }
beforeAll(async () => {
  preview = await startPreview({ port: 0, quiet: true })
})
afterAll(() => preview.close())

const get = (host: string, path: string) =>
  new Promise<string>((resolve, reject) => {
    request({ host: '127.0.0.1', port: preview.port, path, headers: { host } }, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => resolve(body))
    })
      .on('error', reject)
      .end()
  })

describe('edge resolution', () => {
  test('a known combination gets its prerendered page', async () => {
    const html = await get('pl.localhost', '/react-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit')
    expect(html).toContain('data-server-rendered="true"')
    expect(html).toContain('<html lang="pl-PL">')
  })

  test('an unknown combination falls back to the SPA, not a 404', async () => {
    for (const path of ['/react-ssg/index-v1.2.0.html?locale=pt-BR&page=deposit', '/react-ssg/index-v1.2.0.html?locale=pl-PL&page=bonus']) {
      const html = await get('pl.localhost', path)
      expect(html).toContain('<div id="root"></div>')
    }
  })

  test('?entry=spa serves the SPA entry for a known combination', async () => {
    expect(await get('pl.localhost', '/react-ssg/index-v1.2.0.html?locale=pl-PL&page=deposit&entry=spa')).toContain('<div id="root"></div>')
  })
})
