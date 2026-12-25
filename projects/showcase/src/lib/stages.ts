// The start-up chain, stage by stage: when each variant reached each stage, so
// you can see where it waits. The checkouts mark the stages they have
// (`prerender-pay:{stage}` performance marks) and report them with their metrics.

/** In chain order, with what each one means. A variant shows only the stages it marks. */
export const STAGES: Array<{ stage: string; label: string }> = [
  { stage: 'bootstrap', label: 'Entry JS running' },
  { stage: 'skeleton', label: 'Skeleton shown (SPA)' },
  { stage: 'restored', label: 'Build-time state restored (SSG)' },
  { stage: 'upgrade:start', label: 'Client upgrade starts (SSG)' },
  { stage: 'handshake:start', label: 'Host handshake sent' },
  { stage: 'handshake:end', label: 'Host settings received' },
  { stage: 'flags:start', label: 'Remote flags requested (serial chain)' },
  { stage: 'flags:end', label: 'Remote flags received (serial chain)' },
  { stage: 'config:start', label: 'Remote config requested (serial chain)' },
  { stage: 'config:end', label: 'Remote config received (serial chain)' },
  { stage: 'live-data:start', label: 'Live calls start (session, eligibility, translations)' },
  { stage: 'live-data:end', label: 'Live calls done' },
  { stage: 'i18n', label: 'Translations installed (Vue SPA)' },
  { stage: 'payments:resolved', label: 'Payment methods resolved' },
  { stage: 'upgrade:end', label: 'Client upgrade done (SSG)' },
  { stage: 'hydrated', label: 'Hydrated (SSR)' },
  { stage: 'flags:refreshed', label: 'Remote flags arrived in the background (fixed chain)' },
  { stage: 'ready', label: 'Ready: the form is usable' },
]

export const stageLabel = (stage: string): string => STAGES.find((s) => s.stage === stage)?.label ?? stage

/** The stages present in any summary, in chain order (unknown ones last, by name). */
export function stagesIn(summaries: Array<{ stages?: Record<string, number | null> }>): string[] {
  // Results files from before the chain was reported have no stages.
  const seen = new Set(summaries.flatMap((s) => Object.keys(s.stages ?? {})))
  const known = STAGES.map((s) => s.stage).filter((stage) => seen.has(stage))
  const unknown = [...seen].filter((stage) => !STAGES.some((s) => s.stage === stage)).sort()
  return [...known, ...unknown]
}
