import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const dynamic = 'force-dynamic'

/** Written by scripts/build.mjs after `next build`. */
export async function GET() {
  try {
    return new Response(await readFile(join(process.cwd(), '.next', 'build-report.json'), 'utf8'), { headers: { 'content-type': 'application/json' } })
  } catch {
    return Response.json({ error: 'no build report: run pnpm run build' }, { status: 404 })
  }
}
