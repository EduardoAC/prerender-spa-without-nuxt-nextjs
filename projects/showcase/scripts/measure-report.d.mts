import type { VariantSummary } from '../src/lib/stats.ts'
export const VARIANT_IDS: string[]
export const NETWORKS: Record<string, { latency: number; downloadThroughput: number; uploadThroughput: number } | null>
export const USAGE: string
export interface MeasureOptions { runs: number; cpu: number; network: string; profile: string; cache: 'cold' | 'warm'; pages: string; variants: string[]; edge: string; out?: string; help: boolean }
export function parseOptions(argv: string[]): MeasureOptions
export interface PageRef { market: string; locale: string; journey: string }
export function pageList(set: string, markets: { markets: Record<string, { locales: string[] }>; journeys: string[] }): PageRef[]
export function toMarkdown(report: {
  settings: { date: string; runs: number; cpu: number; network: string; profile: string; cache: string; pages: PageRef[] }
  environment: { chromium: string; node: string; platform: string }
  summaries: VariantSummary[]
  pageSummaries: Array<{ page: PageRef; byVariant: Record<string, VariantSummary> }>
  labels: Record<string, string>
}): string
