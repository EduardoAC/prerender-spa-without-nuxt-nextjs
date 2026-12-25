import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { NextConfig } from 'next'

const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version: string }

const config: NextConfig = {
  // Served under the same prefix as the other variants: /react-ssr/v{version}/{page}
  basePath: '/react-ssr',
  poweredByHeader: false,
  compiler: {
    define: {
      __PRERENDER_PAY_VARIANT__: 'react-ssr',
      __PRERENDER_PAY_ENTRY__: 'ssr',
      __APP_VERSION__: pkg.version,
      'import.meta.env.DEV': process.env.NODE_ENV !== 'production',
    },
  },
  turbopack: {
    rules: {
      // The pretend card SDK touches `window` when imported: stub it on the server.
      // Turbopack matches the path relative to its root: `src/…` standalone,
      // `projects/react-ssr/src/…` in the monorepo.
      'card-sdk.ts': [
        {
          condition: { all: [{ not: 'browser' }, { path: /(^|[\\/])src[\\/]sdk[\\/]card-sdk\.ts$/ }] },
          loaders: ['./scripts/client-only-stub-loader.cjs'],
          as: '*.ts',
        },
      ],
    },
  },
}

export default config
