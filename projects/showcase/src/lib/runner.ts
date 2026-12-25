// Runs every selected variant N times, ONE AT A TIME, so variants don't
// compete for the same CPU and network while they're measured.
import type { MetricsMessage } from '../contract/metrics'
import type { StartupScenario } from '../contract/startup'
import type { RunResult } from './stats'

export interface RunPlan {
  variants: string[]
  runs: number
  profile: string
  cache: 'warm' | 'cold'
  hostDelayMs: number
  /** The host's flag for SSG projects: prerendered page or SPA fallback. */
  entry?: 'ssg' | 'spa'
  /** The opt-in start-up scenario every SPA and SSG load asks for. */
  startup?: StartupScenario
  timeoutMs?: number
}

/** Loads one variant in its frame and resolves with its metrics (null on timeout). */
export type LoadVariant = (variant: string, runId: string) => Promise<MetricsMessage | null>

/** The SSR variants have no start-up scenarios (they ignore `?startup=`), so their rows stay as they are. */
export const scenarioFor = (variant: string, startup: StartupScenario = 'default'): StartupScenario => (variant.endsWith('-ssr') ? 'default' : startup)

export const runId = (variant: string, run: number, stamp: number = Date.now()) => `${variant}-${stamp.toString(36)}-${run}`

export async function runPlan(plan: RunPlan, load: LoadVariant, onResult: (result: RunResult) => void, signal?: AbortSignal): Promise<RunResult[]> {
  const results: RunResult[] = []
  for (let run = 1; run <= plan.runs; run += 1) {
    for (const variant of plan.variants) {
      if (signal?.aborted) return results
      const id = runId(variant, run)
      const message = await load(variant, id)
      const result: RunResult = { variant, run, runId: id, profile: plan.profile, cache: plan.cache, hostDelayMs: plan.hostDelayMs, startup: scenarioFor(variant, plan.startup), entry: message?.entry, message }
      results.push(result)
      onResult(result)
    }
  }
  return results
}

/** Resolves with the value, or with null after `ms`. */
export const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])
