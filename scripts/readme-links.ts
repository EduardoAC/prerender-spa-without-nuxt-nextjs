#!/usr/bin/env node
// Renders the attribution blocks in every README from contract/links.json, so
// no URL is ever hand-written (CLAUDE.md Rule 6).
//
//   node scripts/readme-links.ts          rewrite the blocks
//   node scripts/readme-links.ts --check  exit 1 if any block is stale
//
// A block looks like this in a README:
//   <!-- links:further-reading -->
//   …generated…
//   <!-- /links:further-reading -->
//
// Pending URLs (pages not published yet) are replaced by their fallback, and
// links to eduardoac.dev get UTM parameters for attribution.
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
interface LinkEntry {
  url: string
  title?: string
  pending?: boolean
  fallback?: string
}

interface Links {
  author: { name: string }
  utm: { source: string; campaign: string }
  talk: { title: string; event: string; date: string }
  furtherReading: Record<string, string[]>
}

const links: Links = JSON.parse(readFileSync(join(root, 'contract/links.json'), 'utf8'))

export function getEntry(key: string): LinkEntry {
  const entry = key
    .split('.')
    .reduce<unknown>((node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined), links) as
    | Partial<LinkEntry>
    | undefined
  if (!entry?.url) throw new Error(`links.json has no entry "${key}"`)
  return entry as LinkEntry
}

/** The URL readers should be sent to: the fallback while a page is pending. */
export function resolveUrl(key: string, medium: string | null): string {
  const entry = getEntry(key)
  const target = entry.pending ? getEntry(entry.fallback ?? '') : entry
  return withUtm(target.url, medium)
}

export function withUtm(url: string, medium: string | null): string {
  if (!medium || !new URL(url).hostname.endsWith('eduardoac.dev')) return url
  const u = new URL(url)
  u.searchParams.set('utm_source', links.utm.source)
  u.searchParams.set('utm_medium', medium)
  u.searchParams.set('utm_campaign', links.utm.campaign)
  return u.toString()
}

const link = (key: string, medium: string | null, title?: string): string => `[${title ?? getEntry(key).title}](${resolveUrl(key, medium)})`

const formatDate = (iso: string): string =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

const blocks: Record<string, (project: string) => string> = {
  'author-line': () => `By ${link('author.site', 'readme', links.author.name)}`,
  cta: () => `**${link('project.page', 'readme', 'Read the full write-up on eduardoac.dev →')}**`,
  // The GitHub Pages copy: a link once it's deployed (pending: false), a pointer to the section until then.
  demo: () =>
    getEntry('project.demo').pending
      ? 'A static copy of the showcase and the four static variants can run on GitHub Pages: see [The static demo on GitHub Pages](#the-static-demo-on-github-pages).'
      : `${link('project.demo', null, 'Try the static demo on GitHub Pages →')}: the showcase and the four static variants, over your own network. The SSR variants and the network controls run locally.`,
  'talk-callout': () =>
    [
      `> **Talk:** *${links.talk.title}*, ${links.talk.event}, ${formatDate(links.talk.date)}.`,
      `> ${link('talk.page', 'readme', 'Talk page on eduardoac.dev')} · ${link('talk.guild', null, 'Event on guild.host')}`,
    ].join('\n'),
  // The Background section: the second (and last) place the talk is named.
  'talk-background': () =>
    `This repository is the runnable companion to the talk *${links.talk.title}* (${links.talk.event}, ${formatDate(links.talk.date)}). It stands on its own: you don't need to have seen the talk. Slides and the recording: ${link('talk.page', 'readme', 'the talk page on eduardoac.dev')}, and the event on ${link('talk.guild', null, 'guild.host')}.`,
  'further-reading': (project) => {
    const keys = links.furtherReading[project]
    if (!keys) throw new Error(`links.json has no furtherReading entry for "${project}"`)
    const heading = project === 'root' ? '## Further reading on eduardoac.dev' : '## Further reading'
    return [heading, '', ...keys.map((key) => `- ${link(key, 'readme')}`)].join('\n')
  },
  'browser-tests-reading': () =>
    ['Related reading on testing customer journeys from the outside in:', '', ...(links.furtherReading.browserTests ?? []).map((key) => `- ${link(key, 'readme')}`)].join('\n'),
  author: (project) =>
    project === 'root'
      ? [
          '## About the author',
          '',
          `${link('author.site', 'readme', links.author.name)} is a frontend engineer and speaker who works on web performance, payment frontends and edge delivery.`,
          `This repository is part of his work on rendering strategies: ${link('project.page', 'readme', 'read the full write-up')}, see ${link('author.speaker', 'readme', 'his talks')} and ${link('author.blog', 'readme', 'his articles')}, or ${link('author.about', 'readme', 'learn more about him')}.`,
        ].join('\n')
      : [
          '## About the author',
          '',
          `Created by ${link('author.site', 'readme', links.author.name)}. More talks, articles and the full write-up at ${link('author.site', 'readme', 'eduardoac.dev')}.`,
        ].join('\n'),
}

const BLOCK = /<!-- links:([a-z-]+) -->\n[\s\S]*?<!-- \/links:\1 -->/g

export function render(text: string, project: string): string {
  return text.replace(BLOCK, (_, name: string) => {
    const make = blocks[name]
    if (!make) throw new Error(`Unknown links block "${name}"`)
    return `<!-- links:${name} -->\n${make(project)}\n<!-- /links:${name} -->`
  })
}

export function readmes(): { file: string; project: string }[] {
  const files = [{ file: join(root, 'README.md'), project: 'root' }]
  const projectsDir = join(root, 'projects')
  if (existsSync(projectsDir)) {
    for (const name of readdirSync(projectsDir).sort()) {
      const file = join(projectsDir, name, 'README.md')
      if (existsSync(file)) files.push({ file, project: name })
    }
  }
  return files.filter(({ file }) => existsSync(file))
}

/** Returns the READMEs whose blocks are stale. Rewrites them unless `check`. */
export function renderAll({ check = false }: { check?: boolean } = {}): string[] {
  const stale: string[] = []
  for (const { file, project } of readmes()) {
    const before = readFileSync(file, 'utf8')
    const after = render(before, project)
    if (after !== before) {
      stale.push(file)
      if (!check) writeFileSync(file, after)
    }
  }
  return stale
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check')
  const stale = renderAll({ check })
  if (check && stale.length) {
    console.error(`Stale link blocks in:\n${stale.map((f) => `  ${f}`).join('\n')}\nRun: node scripts/readme-links.ts`)
    process.exit(1)
  }
  console.log(check ? 'README link blocks are up to date.' : `Rendered link blocks (${stale.length} file(s) changed).`)
}
