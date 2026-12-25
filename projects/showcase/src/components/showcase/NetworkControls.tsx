import { HStack, Stack } from 'styled-system/jsx'
import { Badge, Field, Input, Text } from '@/components/ui'
import type { Profile } from '@/lib/edge'
import { BANDWIDTHS, CUSTOM, describeNetwork, deviceInfo, type Latency, MAX_LATENCY_MS, parseMs } from '@/lib/network'
import { Choice } from './Choice'

export interface NetworkControlsProps {
  profiles: Record<string, Profile>
  profile: string
  onProfile(value: string): void
  /** The custom round trips as typed. */
  custom: Record<keyof Latency, string>
  onCustom(next: Record<keyof Latency, string>): void
  bandwidth: string
  onBandwidth(value: string): void
  /** What the run will pay, or null while a custom value is invalid. */
  latency: Latency | null
  disabled?: boolean
}

const FIELDS: Array<{ key: keyof Latency; label: string; help: string }> = [
  { key: 'edge', label: 'CDN edge (ms)', help: 'Static files, SSR assets' },
  { key: 'origin', label: 'Origin (ms)', help: 'API calls, SSR documents' },
  { key: 'server', label: 'SSR → API (ms)', help: 'In the same region' },
]

/** The edge's labels carry the figures, which the summary below shows anyway. */
const shortLabel = (label: string) => label.replace(/\s*\(.*\)$/, '')

/** Latency and bandwidth, applied on the edge, and what the device itself is. */
export function NetworkControls({ profiles, profile, onProfile, custom, onCustom, bandwidth, onBandwidth, latency, disabled }: NetworkControlsProps) {
  const device = deviceInfo(navigator as Navigator & { deviceMemory?: number })
  return (
    <Stack gap="3">
      <Choice
        label="Latency"
        value={profile}
        onChange={onProfile}
        disabled={disabled}
        items={[...Object.entries(profiles).map(([value, p]) => ({ value, label: shortLabel(p.label) })), { value: CUSTOM, label: 'Custom' }]}
      />
      {profile === CUSTOM && (
        <HStack gap="4" flexWrap="wrap" alignItems="flex-start" data-testid="custom-latency">
          {FIELDS.map((field) => (
            <Field.Root key={field.key} invalid={parseMs(custom[field.key]) === null} disabled={disabled} w="40">
              <Field.Label>{field.label}</Field.Label>
              <Input
                size="sm"
                type="number"
                min={0}
                max={MAX_LATENCY_MS}
                step={10}
                value={custom[field.key]}
                onChange={(event) => onCustom({ ...custom, [field.key]: event.target.value })}
                data-testid={`latency-${field.key}`}
              />
              <Field.HelperText>{field.help}</Field.HelperText>
              <Field.ErrorText>0 to {MAX_LATENCY_MS} ms</Field.ErrorText>
            </Field.Root>
          ))}
        </HStack>
      )}
      <Choice label="Bandwidth" value={bandwidth} onChange={onBandwidth} disabled={disabled} items={BANDWIDTHS.map(({ value, label }) => ({ value, label }))} />
      <HStack gap="3" flexWrap="wrap" alignItems="flex-start">
        <Text textStyle="sm" fontWeight="medium" minW="24">
          Each request
        </Text>
        <HStack gap="2" flexWrap="wrap" flex="1" data-testid="network-summary">
          {latency ? (
            describeNetwork(latency, bandwidth).map((item) => (
              <Badge key={item.label} variant="outline" size="md">
                {item.label}: {item.value}
              </Badge>
            ))
          ) : (
            <Text textStyle="sm" color="fg.error">
              Fix the custom round trips to run.
            </Text>
          )}
        </HStack>
      </HStack>
      <HStack gap="3" flexWrap="wrap" alignItems="flex-start">
        <Text textStyle="sm" fontWeight="medium" minW="24">
          Your device
        </Text>
        <Stack gap="1" flex="1">
          <HStack gap="2" flexWrap="wrap" data-testid="device">
            <Badge variant="subtle">{device.cores ? `${device.cores} CPU cores` : 'CPU cores not reported'}</Badge>
            <Badge variant="subtle">{device.memoryGb ? `About ${device.memoryGb} GB memory` : 'Memory not reported'}</Badge>
          </HStack>
          <Text textStyle="xs" color="fg.muted">
            A web page can't slow down your CPU or limit its memory, so runs here use your device as it is. For a slow phone's CPU, use a lab run, which throttles the CPU in its own browser.
          </Text>
        </Stack>
      </HStack>
    </Stack>
  )
}
