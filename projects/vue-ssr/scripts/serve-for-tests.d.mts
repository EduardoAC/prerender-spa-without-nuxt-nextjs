export function serveBuilt(options?: { env?: Record<string, string> }): Promise<{ port: number; output(): string; close(): Promise<void> }>
