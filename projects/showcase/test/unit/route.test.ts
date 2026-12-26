import { describe, expect, test } from 'vitest'
import { documentTitle, hrefFor, pagesFor, parseRoute } from '../../src/lib/route'

describe('showcase pages', () => {
  test('the hash names the page; an empty or unknown hash is the home page', () => {
    expect(parseRoute('', false)).toBe('home')
    expect(parseRoute('#/', false)).toBe('home')
    expect(parseRoute('#/race', false)).toBe('race')
    expect(parseRoute('#race', false)).toBe('race')
    expect(parseRoute('#/lab', false)).toBe('lab')
    expect(parseRoute('#/costs?x=1', false)).toBe('costs')
    expect(parseRoute('#/nowhere', false)).toBe('home')
    expect(parseRoute('#/home', false)).toBe('home')
  })

  test('the static build has no lab page, and its hash falls back to home', () => {
    expect(pagesFor(true).map((p) => p.page)).toEqual(['home', 'race', 'costs'])
    expect(parseRoute('#/lab', true)).toBe('home')
  })

  test('links and titles', () => {
    expect(hrefFor('home')).toBe('#/')
    expect(hrefFor('costs')).toBe('#/costs')
    expect(documentTitle('home', 'Full title')).toBe('Full title')
    expect(documentTitle('costs', 'Full title')).toBe('What it costs: SPA vs SSG vs SSR, side by side')
  })
})
