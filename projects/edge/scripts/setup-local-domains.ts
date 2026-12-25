#!/usr/bin/env node
// Local production host names, over HTTPS: https://checkout.prerender-pay.pl/deposit
// and friends, served by the local edge server.
//
//   node scripts/setup-local-domains.ts           check, and print what's missing
//   node scripts/setup-local-domains.ts --certs   make the certificate with mkcert
//
// Two things make it work, and both change your machine, so you run them:
//
// 1. /etc/hosts points each production host at 127.0.0.1. This script prints
//    the lines and a command to add them (it needs sudo); it never edits the file.
// 2. A certificate your browser trusts, for those hosts and for localhost.
//    mkcert makes one: `mkcert -install` adds its local CA to your trust store
//    once, then `--certs` writes .certs/cert.pem and .certs/key.pem.
//
// Without either, nothing breaks: http://localhost:8080 with
// {market}.localhost hosts keeps working with no setup.
import { spawnSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BRAND = 'prerender-pay'

interface MarketsFile {
  tldToMarket: Record<string, string>
}

/** The production host of every market: checkout.prerender-pay.{tld}. */
export function productionHosts(markets: MarketsFile): string[] {
  return Object.keys(markets.tldToMarket).map((tld) => `checkout.${BRAND}.${tld}`)
}

/** Every name the certificate must cover: the production hosts, localhost, and {market}.localhost. */
export function certificateNames(markets: MarketsFile): string[] {
  const local = [...new Set(Object.values(markets.tldToMarket))].map((market) => `${market}.localhost`)
  return [...productionHosts(markets), 'localhost', ...local, '127.0.0.1', '::1']
}

/** The /etc/hosts lines still missing, given the file's current text. */
export function missingHostsLines(hostsFile: string, hosts: string[]): string[] {
  const mapped = new Set<string>()
  for (const line of hostsFile.split('\n')) {
    const [address, ...names] = line.replace(/#.*/, '').trim().split(/\s+/)
    if (address === '127.0.0.1' || address === '::1') names.forEach((name) => mapped.add(name.toLowerCase()))
  }
  return hosts.filter((host) => !mapped.has(host)).map((host) => `127.0.0.1 ${host}`)
}

/** The names a certificate doesn't cover. */
export function uncoveredNames(pem: string, names: string[]): string[] {
  const cert = new X509Certificate(pem)
  return names.filter((name) => (name.includes(':') || /^\d/.test(name) ? !cert.checkIP(name) : !cert.checkHost(name)))
}

async function main(): Promise<void> {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const markets = JSON.parse(readFileSync(join(root, 'fixtures/markets.json'), 'utf8')) as MarketsFile
  const hosts = productionHosts(markets)
  const names = certificateNames(markets)
  const certs = process.env.EDGE_CERTS ?? join(root, '.certs')
  const certFile = join(certs, 'cert.pem')
  const keyFile = join(certs, 'key.pem')
  // On PATH, or where Homebrew puts it: a shell without Homebrew's PATH still finds it.
  const mkcert = ['mkcert', '/opt/homebrew/bin/mkcert', '/usr/local/bin/mkcert'].find((bin) => spawnSync(bin, ['-help'], { stdio: 'ignore' }).status === 0)
  const hasMkcert = mkcert !== undefined
  // Repeat the command as it was run: through pnpm, or with node directly.
  const again = process.env.npm_lifecycle_event ? 'pnpm run setup:domains --certs' : `node ${relative(process.cwd(), fileURLToPath(import.meta.url))} --certs`

  if (process.argv.includes('--certs')) {
    if (!mkcert) {
      console.error('mkcert is not installed. On macOS: brew install mkcert (other systems: https://github.com/FiloSottile/mkcert#installation).')
      process.exit(1)
    }
    mkdirSync(certs, { recursive: true })
    const made = spawnSync(mkcert, ['-cert-file', certFile, '-key-file', keyFile, ...names], { stdio: 'inherit' })
    if (made.status !== 0) process.exit(made.status ?? 1)
  }

  let ready = true
  console.log('Local production host names\n')

  // 1. /etc/hosts
  const hostsPath = process.platform === 'win32' ? 'C:\\Windows\\System32\\drivers\\etc\\hosts' : '/etc/hosts'
  const missing = missingHostsLines(existsSync(hostsPath) ? readFileSync(hostsPath, 'utf8') : '', hosts)
  if (missing.length) {
    ready = false
    console.log(`✗ ${hostsPath} doesn't map ${missing.length} host(s) to 127.0.0.1. Add these lines (needs admin rights):\n`)
    console.log(missing.map((line) => `    ${line}`).join('\n'))
    if (process.platform !== 'win32') console.log(`\n  For example:\n\n    printf '%s\\n' ${missing.map((line) => `'${line}'`).join(' ')} | sudo tee -a /etc/hosts\n`)
  } else {
    const resolved = await Promise.all(hosts.map((host) => lookup(host).then((r) => r.address, () => 'nothing')))
    const wrong = hosts.filter((_, i) => resolved[i] !== '127.0.0.1' && resolved[i] !== '::1')
    if (wrong.length) {
      ready = false
      console.log(`✗ ${hostsPath} has the lines, but ${wrong.join(', ')} still resolve elsewhere. Flush the DNS cache (macOS: sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder).`)
    } else console.log(`✓ ${hosts.join(', ')} → 127.0.0.1`)
  }

  // 2. The certificate
  if (!existsSync(certFile) || !existsSync(keyFile)) {
    ready = false
    console.log(`\n✗ No certificate in ${certs}.`)
    if (!hasMkcert) console.log('  Install mkcert first. On macOS: brew install mkcert')
    console.log('  Once per machine, trust its local CA:         mkcert -install')
    console.log(`  And make the certificate:                     ${again}`)
  } else {
    const uncovered = uncoveredNames(readFileSync(certFile, 'utf8'), names)
    if (uncovered.length) {
      ready = false
      console.log(`\n✗ The certificate doesn't cover ${uncovered.join(', ')}. Make it again: ${again}`)
    } else console.log(`✓ Certificate for ${names.length} names in ${certs}`)
  }

  console.log(
    ready
      ? '\nReady. Start the demo (pnpm start at the repo root) and open https://localhost, or https://localhost:8443 if port 443 is taken.\nA checkout on its own: https://checkout.prerender-pay.pl/vue-ssg/deposit?locale=en-GB'
      : '\nUntil then, everything works on http://localhost:8080 with {market}.localhost hosts.',
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
