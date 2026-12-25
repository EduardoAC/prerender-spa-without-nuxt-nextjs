// Vite plugin: emit the entry as a versioned file plus a stable alias, and a
// build report the showcase reads.
//
//   dist/index-v1.2.0.html   versioned: what hosts load
//   dist/index.html          stable alias: same content, for a host that
//                            resolves the version late (a direct refresh)
//   dist/build-report.json   pages, build time, dist size
import { copyFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

function dirBytes(dir: string): number {
  return readdirSync(dir).reduce((total, name) => {
    const path = join(dir, name)
    return total + (statSync(path).isDirectory() ? dirBytes(path) : statSync(path).size)
  }, 0)
}

export function versionedEntry(options: { variant: string; version: string; outDir?: string }): Plugin {
  let started = 0
  let outDir = options.outDir ?? 'dist'
  return {
    name: 'prerender-pay-versioned-entry',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    buildStart() {
      started = Date.now()
    },
    closeBundle() {
      copyFileSync(join(outDir, 'index.html'), join(outDir, `index-v${options.version}.html`))
      const report = {
        variant: options.variant,
        version: options.version,
        strategy: 'spa',
        pages: 1,
        buildMs: Date.now() - started,
        distBytes: dirBytes(outDir),
        builtAt: new Date().toISOString(),
      }
      writeFileSync(join(outDir, 'build-report.json'), `${JSON.stringify(report, null, 2)}\n`)
    },
  }
}
