#!/usr/bin/env node
// The whole prerender, in one file you can read in one sitting. No framework:
//
//  1. Client build (vite.ssg.config.ts): the browser entry, which restores the
//     state, runs the client upgrade and then mounts. Assets go under /react-ssg/ssg/.
//  2. Server build: the same app for Node (src/ssg/entry-server.tsx), with
//     client-only SDKs stubbed (scripts/client-only-stubs.ts).
//  3. For every market × locale × journey: stand-ins → renderToString → write
//     the client's index.html with the markup and the serialised state.
//  4. Version every page (index-v{version}.html + index.html alias), write the
//     build report, clean up.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import { finishSsgBuild } from './post-build.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const pkg: { version: string } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const configFile = join(root, 'vite.ssg.config.ts')
const dist = join(root, 'dist')
const out = join(dist, 'ssg')
const temp = join(root, '.prerender-temp')
const startedAt = Date.now()

// 1. Client build.
await build({ configFile, root, logLevel: 'warn' })

// 2. Server build. Dependencies stay external and load from node_modules.
await build({
  configFile,
  root,
  logLevel: 'warn',
  build: { ssr: 'src/ssg/entry-server.tsx', outDir: temp, emptyOutDir: true, rollupOptions: { output: { entryFileNames: 'entry-server.mjs' } } },
})
interface Page {
  market: string
  locale: string
  journey: string
}
const { pages, render }: { pages(): Page[]; render(page: Page): { html: string; state: unknown } } = await import(
  pathToFileURL(join(temp, 'entry-server.mjs')).href
)

// Inline state must not close the <script> tag it lives in.
const serialize = (state: unknown): string => JSON.stringify(state).replace(/</g, '\\u003c')

// 3. Render every page into the client's HTML template.
const template = readFileSync(join(out, 'index.html'), 'utf8')
if (!template.includes('<div id="root"></div>') || !template.includes('<html lang="en">')) {
  throw new Error('index.html must contain <html lang="en"> and an empty <div id="root"></div>')
}
for (const page of pages()) {
  const { html, state } = render(page)
  const document = template
    .replace('<html lang="en">', `<html lang="${page.locale}">`)
    .replace(
      '<div id="root"></div>',
      () => `<div id="root" data-server-rendered="true">${html}</div><script>window.__INITIAL_STATE__=${serialize(state)}</script>`,
    )
  const dir = join(out, page.market, page.locale, page.journey)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), document)
}

// 4. Versions, report, clean-up.
rmSync(temp, { recursive: true, force: true })
const report = finishSsgBuild({ outDir: dist, ssgDir: out, version: pkg.version, variant: 'react-ssg', startedAt })
console.log(`[react-ssg] ${report.pages} pages, ${report.buildMs} ms, JS ${report.jsBytes.spa} B (SPA) vs ${report.jsBytes.ssg} B (prerender entry)`)
