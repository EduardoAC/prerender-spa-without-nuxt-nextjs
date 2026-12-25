// Runs every selected variant N times, ONE AT A TIME, so variants don't
// compete for the same CPU and network while they're measured.
import type { MetricsMessage } from '../contract/metrics'
import type { RunResult } from './stats'

export interface RunPlan {
  variants: string[]
  runs: number
  profile: string
  cache: 'warm' | 'cold'
  hostDelayMs: number
  /** The host's flag for SSG projects: prerendered page or SPA fallback. */
  entry?: 'ssg' | 'spa'
  timeoutMs?: number
}

/** Loads one variant in its frame and resolves with its metrics (null on timeout). */
export type LoadVariant = (variant: string, runId: string) => Promise<MetricsMessage | null>

export const runId = (variant: string, run: number, stamp: number = Date.now()) => `${variant}-${stamp.toString(36)}-${run}`

export async function runPlan(plan: RunPlan, load: LoadVariant, onResult: (result: RunResult) => void, signal?: AbortSignal): Promise<RunResult[]> {
  const results: RunResult[] = []
  for (let run = 1; run <= plan.runs; run += 1) {
    for (const variant of plan.variants) {
      if (signal?.aborted) return results
      const id = runId(variant, run)
      const message = await load(variant, id)
      const result: RunResult = { variant, run, runId: id, profile: plan.profile, cache: plan.cache, hostDelayMs: plan.hostDelayMs, entry: message?.entry, message }
      results.push(result)
      onResult(result)
    }
  }
  return results
}

/** Resolves with the value, or with null after `ms`. */
export const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])
