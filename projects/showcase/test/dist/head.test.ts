// The built showcase (dist/): run `npm run build` first.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import links from '../../src/contract/links.json'

const dist = new URL('../../dist/', import.meta.url)
const html = existsSync(new URL('index.html', dist)) ? readFileSync(new URL('index.html', dist), 'utf8') : ''
const js = html ? readdirSync(new URL('assets/', dist)).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(`assets/${f}`, dist), 'utf8')).join('\n') : ''

describe.skipIf(!html)('built showcase', () => {
  test('author meta, rel=author to the about page', () => {
    expect(html).toContain(`<meta name="author" content="${links.author.name}" />`)
    expect(html).toContain(`<link rel="author" href="${links.author.about.url}" />`)
  })

  test('JSON-LD SoftwareSourceCode, the author a Person whose sameAs is the GitHub profile only', () => {
    const jsonLd = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]!)
    expect(jsonLd['@type']).toBe('SoftwareSourceCode')
    expect(jsonLd.author).toEqual({ '@type': 'Person', name: links.author.name, url: links.author.site.url, sameAs: [links.author.github.url] })
  })

  test('the footer and the primary call to action ship in the bundle', () => {
    expect(js).toContain('Created by ')
    expect(js).toContain('Read the full write-up on eduardoac.dev')
    expect(js).toContain('About this demo')
  })

  test('no social networks anywhere', () => {
    expect(`${html}\n${js}`).not.toMatch(/linkedin\.com|twitter\.com|x\.com\/|facebook\.com|instagram\.com|mastodon/i)
  })
})
