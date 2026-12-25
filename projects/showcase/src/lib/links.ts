// Links back to the creator, from the synced contract/links.json (CLAUDE.md
// Rule 6). Pending pages resolve to their fallback, and every eduardoac.dev
// link carries the showcase's UTM parameters.
import links from '../contract/links.json'

interface LinkEntry {
  url: string
  title: string
  pending?: boolean
  fallback?: string
}

const lookup = (key: string): LinkEntry => {
  const entry = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], links) as LinkEntry | undefined
  if (!entry?.url) throw new Error(`links.json has no entry "${key}"`)
  return entry
}

export function withUtm(url: string, medium = 'showcase'): string {
  const parsed = new URL(url)
  if (!parsed.hostname.endsWith('eduardoac.dev')) return url
  parsed.searchParams.set('utm_source', links.utm.source)
  parsed.searchParams.set('utm_medium', medium)
  parsed.searchParams.set('utm_campaign', links.utm.campaign)
  return parsed.toString()
}

export interface ResolvedLink {
  href: string
  title: string
}

/** The URL readers should be sent to (the fallback while a page is pending), with its title. */
export function link(key: string): ResolvedLink {
  const entry = lookup(key)
  const target = entry.pending && entry.fallback ? lookup(entry.fallback) : entry
  return { href: withUtm(target.url), title: entry.title }
}

export const AUTHOR = links.author.name
export const TALK = links.talk
export const ABOUT_LINKS = links.furtherReading.showcase.map(link)
