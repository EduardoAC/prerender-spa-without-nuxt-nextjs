import { readFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
export const readJson = <T = any>(path: string): T => JSON.parse(readFileSync(new URL(path, root), 'utf8'))
/** A locale's source text, as plain JSON (the app gets the same file precompiled). */
export const messages = (locale: string) => readJson<Record<string, any>>(`src/spa/translations/${locale}.json`)
