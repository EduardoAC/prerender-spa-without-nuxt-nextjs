#!/usr/bin/env node
// `pnpm run pages:build`: the static half of the demo as one folder of files,
// for GitHub Pages (.github/workflows/pages.yml) or any other static host.
//
//   node scripts/build-pages.ts                  build for /{repo}/ (a project site on github.io)
//   node scripts/build-pages.ts --base /         build for a host of its own (a custom domain)
//   node scripts/build-pages.ts --no-build       reassemble _site/ from the dist/ folders as they are
//
// What a static host can't do, and what this build does instead:
//
//  - It serves the site under a path (/{repo}/), so the four static variants
//    and the showcase are built with SITE_BASE, which each Vite config reads.
//  - It can't rewrite a request, so there's no CloudFront Function. The
//    showcase (built with VITE_STATIC_SITE=pages) asks for the file the
//    function would have picked, and each SPA entry is copied to its page
//    paths (/vue-spa/deposit/index.html), where the function would have
//    served it.
//  - It can't read a query string, so the mock API becomes JSON files, in the
//    layout the AWS deploy uploads (/api/pl/eligibility/deposit.json). Every
//    checkout page gets a <meta name="prerender-pay:api"> naming that folder,
//    and the API client (src/services/api.ts) reads it.
//  - It runs no code per request, so there are no SSR variants and no network
//    profiles. Those need the local demo (pnpm start). The lab runs in the
//    visitor's browser instead (projects/showcase/src/lib/browser-lab.ts).
//
// The variants are built in place, so their dist/ folders end up built for
// this base. `pnpm run build` (or `pnpm start`, which builds first) puts them back.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '_site')
const VARIANTS = ['vue-spa', 'vue-ssg', 'react-spa', 'react-ssg']
const API_META = 'prerender-pay:api'

interface Markets {
  journeys: string[]
  markets: Record<string, unknown>
}
const markets: Markets = JSON.parse(readFileSync(join(root, 'contract/fixtures/markets.json'), 'utf8'))
const links: { project: { repo: { url: string } } } = JSON.parse(readFileSync(join(root, 'contract/links.json'), 'utf8'))

/** `/`, or `/{path}/`: always one leading and one trailing slash. */
export const normaliseBase = (value: string): string => `/${value.replace(/^\/+|\/+$/g, '')}/`.replace('//', '/')

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index === -1 ? undefined : process.argv[index + 1]
}

// A project site on github.io lives under the repository's name.
const repoName = new URL(links.project.repo.url).pathname.split('/').filter(Boolean).at(-1)!
const base = normaliseBase(argument('--base') ?? process.env.SITE_BASE ?? `/${repoName}/`)
const build = !process.argv.includes('--no-build')

function run(project: string, env: Record<string, string>): void {
  console.log(`\n▶ building ${project} for ${base}`)
  const result = spawnSync('pnpm', ['--dir', `projects/${project}`, 'run', 'build'], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } })
  if (result.status !== 0) {
    console.error(`✗ build failed for ${project}`)
    process.exit(result.status ?? 1)
  }
}

function htmlFiles(dir: string): string[] {
  const found: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) found.push(...htmlFiles(path))
    else if (name.endsWith('.html')) found.push(path)
  }
  return found
}

function fail(message: string): never {
  console.error(`✗ ${message}`)
  process.exit(1)
}

if (build) {
  for (const variant of VARIANTS) run(variant, { SITE_BASE: base })
  run('showcase', { SITE_BASE: base, VITE_STATIC_SITE: 'pages' })
}

rmSync(out, { recursive: true, force: true })

// The showcase at the site's root.
cpSync(join(root, 'projects/showcase/dist'), out, { recursive: true })
const showcase = readFileSync(join(out, 'index.html'), 'utf8')
if (!showcase.includes(`src="${base}assets/`)) fail(`projects/showcase/dist wasn't built for ${base}. Run without --no-build.`)

// Each variant under its prefix, with its SPA entry at every page path.
const apiRoot = `${base}api/`
const meta = `<meta name="${API_META}" content="${apiRoot}" />`
let pages = 0
for (const variant of VARIANTS) {
  const dist = join(root, 'projects', variant, 'dist')
  if (!existsSync(join(dist, 'index.html'))) fail(`projects/${variant}/dist has no index.html. Run without --no-build.`)
  const target = join(out, variant)
  cpSync(dist, target, { recursive: true })
  const entry = readFileSync(join(target, 'index.html'), 'utf8')
  if (!entry.includes(`${base}${variant}/assets/`)) fail(`projects/${variant}/dist wasn't built for ${base}. Run without --no-build.`)
  for (const journey of markets.journeys) {
    mkdirSync(join(target, journey), { recursive: true })
    writeFileSync(join(target, journey, 'index.html'), entry)
  }
  for (const file of htmlFiles(target)) {
    const html = readFileSync(file, 'utf8')
    // Before </head>: after <meta charset>, and in place long before the module scripts run.
    const withMeta = html.replace('</head>', `  ${meta}\n  </head>`)
    if (withMeta === html) fail(`${relative(out, file)} has no </head>`)
    writeFileSync(file, withMeta)
    pages += 1
  }
}

// The mock API as files: what the edge server answers, at the keys the AWS deploy uses.
const fixtures = join(root, 'contract/fixtures')
let apiFiles = 0
for (const market of Object.keys(markets.markets)) {
  const folder = join(out, 'api', market)
  mkdirSync(join(folder, 'eligibility'), { recursive: true })
  cpSync(join(fixtures, 'player', `${market}.json`), join(folder, 'player.json'))
  apiFiles += 1
  for (const journey of markets.journeys) {
    cpSync(join(fixtures, 'eligibility', `${market}-${journey}.json`), join(folder, 'eligibility', `${journey}.json`))
    apiFiles += 1
  }
}

// No Jekyll: GitHub Pages would otherwise skip files whose names start with "_".
writeFileSync(join(out, '.nojekyll'), '')

console.log(`\n✓ _site/ for ${base}: the showcase, ${VARIANTS.length} static variants (${pages} HTML pages) and ${apiFiles} API files.`)
console.log('  Preview it as GitHub Pages serves it: pnpm run pages:preview')
if (build) console.log('  The variants\' dist/ folders are now built for this base: run pnpm run build before the local edge uses them.')
