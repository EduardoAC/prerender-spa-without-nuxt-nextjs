import { HStack, Stack } from 'styled-system/jsx'
import { Badge, Heading, Text } from '../ui'
import type { CheckoutModel } from './types'

export function CheckoutHeader({ model }: { model: CheckoutModel }) {
  return (
    <Stack gap="2">
      <HStack justify="space-between" gap="2">
        <Text textStyle="sm" fontWeight="semibold" color="fg.muted">
          {model.t('brand')}
        </Text>
        <HStack gap="2">
          <Badge variant="outline">{model.t(`market.${model.market}`)}</Badge>
          <Badge>{model.locale}</Badge>
        </HStack>
      </HStack>
      <Heading as="h1" textStyle="2xl">
        {model.t(`title.${model.journey}`)}
      </Heading>
    </Stack>
  )
}
