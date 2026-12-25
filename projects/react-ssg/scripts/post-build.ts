// Post-build steps, shared by both Vite configs.
//
//   dist/index.html, dist/index-v{version}.html     the SPA entry (the fallback)
//   dist/ssg/{m}/{l}/{p}/index-v{version}.html     a prerendered page (versioned)
//   dist/ssg/{m}/{l}/{p}/index.html                its stable alias
//   dist/build-report.json                         what the showcase reads
import { copyFileSync, existsSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
const bytes = (files: string[]): number => files.reduce((total, file) => total + statSync(file).size, 0)
const js = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => join(dir, f)) : [])

/** SPA path: spa.html becomes the versioned entry plus its alias. */
export function finishSpaBuild({ outDir, version }: { outDir: string; version: string }): void {
  renameSync(join(outDir, 'spa.html'), join(outDir, 'index.html'))
  copyFileSync(join(outDir, 'index.html'), join(outDir, `index-v${version}.html`))
}

/** Prerender path: version every page, drop the unrendered template, write the report. */
export interface SsgBuildReport {
  variant: string
  version: string
  strategy: 'ssg'
  pages: number
  buildMs: number
  distBytes: number
  jsBytes: { spa: number; ssg: number }
  builtAt: string
}

export function finishSsgBuild({
  outDir,
  ssgDir,
  version,
  variant,
  startedAt,
}: {
  outDir: string
  ssgDir: string
  version: string
  variant: string
  startedAt: number
}): SsgBuildReport {
  // vite-ssg leaves the client template (an empty #app) at the root of its outDir.
  rmSync(join(ssgDir, 'index.html'), { force: true })
  // The SSR manifest is a build input (preload links), not something to serve.
  rmSync(join(ssgDir, '.vite'), { recursive: true, force: true })
  const pages = walk(ssgDir).filter((file) => file.endsWith('/index.html'))
  for (const page of pages) copyFileSync(page, page.replace(/index\.html$/, `index-v${version}.html`))
  const report: SsgBuildReport = {
    variant,
    version,
    strategy: 'ssg',
    pages: pages.length,
    buildMs: Date.now() - startedAt,
    distBytes: bytes(walk(outDir)),
    // The cost of eager imports: the prerender entry ships every method's UI up front.
    jsBytes: { spa: bytes(js(join(outDir, 'assets'))), ssg: bytes(js(join(ssgDir, 'assets'))) },
    builtAt: new Date().toISOString(),
  }
  writeFileSync(join(outDir, 'build-report.json'), `${JSON.stringify(report, null, 2)}\n`)
  return report
}
