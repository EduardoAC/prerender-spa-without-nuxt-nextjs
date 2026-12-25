import { Container, HStack, Stack } from 'styled-system/jsx'
import { Skeleton, Text } from '../ui'

/** The SPA's first paint: the shape of the checkout, nothing usable yet. */
export function CheckoutSkeleton() {
  return (
    <Container maxW="xl" py="6" px="4">
      <Stack gap="6" aria-busy="true" data-testid="skeleton">
        <Stack gap="2">
          <HStack justify="space-between" gap="2">
            <Text textStyle="sm" fontWeight="semibold" color="fg.muted">
              Prerender Pay
            </Text>
            <Skeleton height="5" width="24" />
          </HStack>
          <Skeleton height="8" width="3/4" />
        </Stack>
        <Skeleton height="20" />
        <Stack gap="3">
          <Skeleton height="5" width="32" />
          <Skeleton height="16" />
          <Skeleton height="16" />
        </Stack>
        <Skeleton height="10" />
        <Skeleton height="12" />
      </Stack>
    </Container>
  )
}
