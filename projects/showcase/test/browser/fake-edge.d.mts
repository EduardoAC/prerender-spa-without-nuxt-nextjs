export function startFakeEdge(): Promise<{ port: number; sessions: Array<Record<string, unknown>>; close(): Promise<void> }>
