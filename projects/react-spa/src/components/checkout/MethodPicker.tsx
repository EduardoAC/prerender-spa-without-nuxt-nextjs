import { Stack } from 'styled-system/jsx'
import { useTranslation } from 'react-i18next'
import { RadioCardGroup, Text } from '../ui'
import type { CheckoutModel } from './types'

export function MethodPicker({ model, onSelect }: { model: CheckoutModel; onSelect: (method: string) => void }) {
  const { t } = useTranslation()
  // Controlled by the model: the selected method lives in the store.
  return (
    <RadioCardGroup.Root
      value={model.selected}
      onValueChange={(details) => details.value && onSelect(details.value)}
      orientation="vertical"
      name="method"
      data-testid="method-picker"
    >
      <RadioCardGroup.Label>{t('methods.label')}</RadioCardGroup.Label>
      {model.methods.map((method) => (
        <RadioCardGroup.Item key={method.id} value={method.id} data-testid={`method-${method.id}`}>
          <Stack gap="0.5" flex="1">
            <RadioCardGroup.ItemText>{t(`methods.${method.id}`)}</RadioCardGroup.ItemText>
            <Text textStyle="sm" color="fg.muted">
              {t(`hints.${method.id}`)}
            </Text>
          </Stack>
          <RadioCardGroup.ItemControl />
          <RadioCardGroup.ItemHiddenInput />
        </RadioCardGroup.Item>
      ))}
    </RadioCardGroup.Root>
  )
}
