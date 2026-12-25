export function finishSpaBuild(options: { outDir: string; version: string }): void
export function finishSsgBuild(options: { outDir: string; ssgDir: string; version: string; variant: string; startedAt: number }): {
  pages: number
  buildMs: number
  distBytes: number
  jsBytes: { spa: number; ssg: number }
}
