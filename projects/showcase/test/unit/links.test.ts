import { describe, expect, test } from 'vitest'
import links from '../../src/contract/links.json'
import { ABOUT_LINKS, link, withUtm } from '../../src/lib/links'

describe('links back to the creator', () => {
  test('a pending page resolves to its fallback, with the showcase UTM parameters', () => {
    const writeUp = link('project.page')
    expect(links.project.page.pending).toBe(true)
    expect(writeUp.href).toBe('https://eduardoac.dev/projects?utm_source=github&utm_medium=showcase&utm_campaign=prerender-spa-without-nuxt-nextjs')
    expect(writeUp.title).toBe('Read the full write-up on eduardoac.dev')
  })

  test('only eduardoac.dev links get UTM parameters', () => {
    expect(withUtm(links.talk.guild.url)).toBe(links.talk.guild.url)
  })

  test('the About panel uses the showcase list from links.json, and no social networks', () => {
    expect(ABOUT_LINKS).toHaveLength(links.furtherReading.showcase.length)
    for (const item of ABOUT_LINKS) expect(new URL(item.href).hostname).toMatch(/(^|\.)eduardoac\.dev$|^guild\.host$/)
  })
})
