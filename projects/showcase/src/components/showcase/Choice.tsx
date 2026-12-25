import { HStack } from 'styled-system/jsx'
import { SegmentGroup, Text } from '@/components/ui'

export interface ChoiceProps {
  label: string
  value: string
  items: Array<{ value: string; label: string }>
  onChange(value: string): void
  disabled?: boolean
}

/** One single-choice control: a Park UI segment group with a label. */
export function Choice({ label, value, items, onChange, disabled }: ChoiceProps) {
  return (
    <HStack gap="3" flexWrap="wrap">
      <Text textStyle="sm" fontWeight="medium" minW="24">
        {label}
      </Text>
      <SegmentGroup.Root size="sm" value={value} disabled={disabled} onValueChange={(details) => details.value && onChange(details.value)} aria-label={label}>
        <SegmentGroup.Indicator />
        <SegmentGroup.Items items={items} />
      </SegmentGroup.Root>
    </HStack>
  )
}
