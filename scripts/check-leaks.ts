#!/usr/bin/env node
// Confidentiality scan (CLAUDE.md Rule 5). Scans every tracked or
// about-to-be-tracked file for terms that must never be published.
//
// The terms live in .context/leak-terms.txt: a local-only, gitignored file
// with one case-insensitive regular expression per line. When that file is
// missing (CI, a fresh clone) the scan falls back to generic patterns. Either
// way it never prints the terms themselves: only file, line, column and the
// index of the pattern that matched.
//
// Allowed on purpose: only the exact URL of the author's public
// continuous-deployment article (contract/links.json →
// articles.continuousDeployment). The fictional brand and hosts
// (Prerender Pay, checkout.prerender-pay.*) need no exception.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const termsFile = join(root, '.context/leak-terms.txt')

const GENERIC = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b[a-z0-9-]+\.atlassian\.net\b/i,
  /\b[a-z0-9.-]+\.(corp|internal|intranet)\b(?![-\w])/i,
  /\bxox[abpr]-[0-9A-Za-z-]{10,}/,
]

const local = existsSync(termsFile)
const patterns = local
  ? readFileSync(termsFile, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => new RegExp(line, 'gi'))
  : GENERIC.map((re) => new RegExp(re.source, `g${re.flags.replace('g', '')}`))

const links: { articles: { continuousDeployment: { url: string } } } = JSON.parse(readFileSync(join(root, 'contract/links.json'), 'utf8'))
const allowedUrl = links.articles.continuousDeployment.url
const ALLOWED = [new RegExp(allowedUrl.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'), 'g')]

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root })
  .toString()
  .split('\0')
  .filter(Boolean)
  .filter((file) => !file.startsWith('.context/'))

const findings: string[] = []
for (const file of files) {
  const path = join(root, file)
  // A nested git worktree (under .claude/, say) is listed as a directory: its own files aren't this repo's.
  if (!existsSync(path) || statSync(path).isDirectory()) continue
  const buffer = readFileSync(path)
  if (buffer.subarray(0, 8000).includes(0)) continue // binary
  const lines = buffer.toString('utf8').split('\n')
  lines.forEach((original, index) => {
    let line = original
    for (const allowed of ALLOWED) line = line.replace(allowed, (match) => ' '.repeat(match.length))
    patterns.forEach((pattern, patternIndex) => {
      pattern.lastIndex = 0
      const match = pattern.exec(line)
      if (match) findings.push(`${file}:${index + 1}:${match.index + 1}  matches pattern #${patternIndex + 1}`)
    })
  })
}

const source = local ? 'local term list' : 'generic patterns (no .context/leak-terms.txt)'
if (findings.length) {
  console.error(`check-leaks: ${findings.length} finding(s) using the ${source}:\n  ${findings.join('\n  ')}`)
  process.exit(1)
}
console.log(`check-leaks: ${files.length} files clean (${patterns.length} patterns, ${source}).`)
