import { HStack, Stack } from 'styled-system/jsx'
import { useTranslation } from 'react-i18next'
import { Badge, Heading, Text } from '../ui'
import type { CheckoutModel } from './types'

export function CheckoutHeader({ model }: { model: CheckoutModel }) {
  const { t } = useTranslation()
  return (
    <Stack gap="2">
      <HStack justify="space-between" gap="2">
        <Text textStyle="sm" fontWeight="semibold" color="fg.muted">
          {t('brand')}
        </Text>
        <HStack gap="2">
          <Badge variant="outline">{t(`market.${model.market}`)}</Badge>
          <Badge>{model.locale}</Badge>
        </HStack>
      </HStack>
      <Heading as="h1" textStyle="2xl">
        {t(`title.${model.journey}`)}
      </Heading>
    </Stack>
  )
}
