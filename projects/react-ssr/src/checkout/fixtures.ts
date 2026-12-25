// Standalone mock API: the same fixtures the edge serves in the full demo.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const FILE = /^[a-zA-Z-]+\.json$/

/** `folder` is one of ours; `file` comes from the URL, so it's checked. */
export async function fixtureResponse(folder: 'player' | 'eligibility' | 'i18n', file: string): Promise<Response> {
  if (!FILE.test(file)) return Response.json({ error: 'not found' }, { status: 404 })
  try {
    const body = await readFile(join(process.cwd(), 'fixtures', folder, file), 'utf8')
    return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
  } catch {
    return Response.json({ error: 'not found' }, { status: 404 })
  }
}
