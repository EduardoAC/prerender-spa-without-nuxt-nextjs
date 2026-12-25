import { requestSettings, type HandshakeResult } from '@/contract/handshake'

/** The app's side of the host contract: the settings handshake. */
export interface HostAdapter {
  connect(): Promise<HandshakeResult>
}

export function createHostAdapter(options: { variant: string; version: string; timeoutMs?: number }): HostAdapter {
  return {
    connect: () => requestSettings(options),
  }
}
