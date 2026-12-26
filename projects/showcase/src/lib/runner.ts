// Runs every selected variant N times, in one of two orders:
// - sequential: ONE AT A TIME, so variants don't compete for the same CPU and
//   network while they're measured;
// - concurrent: each round starts every variant at the same moment, a race.
//   They share the CPU and the downlink, so the numbers are higher than alone,
//   and their results are tagged (`order: 'concurrent'`) and kept apart.
import type { MetricsMessage } from '../contract/metrics'
import type { StartupScenario } from '../contract/startup'
import type { RunOrder, RunResult } from './stats'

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
  /** Sequential unless asked. A single variant always runs alone, so it's sequential. */
  order?: RunOrder
}

/** Loads one variant in its frame and resolves with its metrics (null on timeout). */
export type LoadVariant = (variant: string, runId: string) => Promise<MetricsMessage | null>

/** The SSR variants have no start-up scenarios (they ignore `?startup=`), so their rows stay as they are. */
export const scenarioFor = (variant: string, startup: StartupScenario = 'default'): StartupScenario => (variant.endsWith('-ssr') ? 'default' : startup)

export const runId = (variant: string, run: number, stamp: number = Date.now()) => `${variant}-${stamp.toString(36)}-${run}`

export async function runPlan(plan: RunPlan, load: LoadVariant, onResult: (result: RunResult) => void, signal?: AbortSignal): Promise<RunResult[]> {
  const results: RunResult[] = []
  const order: RunOrder = plan.order === 'concurrent' && plan.variants.length > 1 ? 'concurrent' : 'sequential'
  const measure = async (variant: string, run: number) => {
    const id = runId(variant, run)
    const message = await load(variant, id)
    const result: RunResult = { variant, run, runId: id, profile: plan.profile, cache: plan.cache, hostDelayMs: plan.hostDelayMs, startup: scenarioFor(variant, plan.startup), entry: message?.entry, order, message }
    results.push(result)
    onResult(result)
  }
  for (let run = 1; run <= plan.runs; run += 1) {
    if (order === 'concurrent') {
      if (signal?.aborted) return results
      // Every frame is navigated in the same tick; the round ends when the slowest reports or times out.
      await Promise.all(plan.variants.map((variant) => measure(variant, run)))
      continue
    }
    for (const variant of plan.variants) {
      if (signal?.aborted) return results
      await measure(variant, run)
    }
  }
  return results
}

/** Resolves with the value, or with null after `ms`. */
export const withTimeout = <T,>(promise: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])
