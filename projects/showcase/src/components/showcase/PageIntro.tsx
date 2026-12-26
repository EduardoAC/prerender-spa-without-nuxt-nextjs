import type { ReactNode } from 'react'
import { Stack } from 'styled-system/jsx'
import { Heading, Text } from '@/components/ui'

/** The top of an experiment's page: its name, and what it shows in a sentence or two. */
export function PageIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack gap="3">
      <Heading as="h1" textStyle="3xl">
        {title}
      </Heading>
      <Text color="fg.muted" maxW="3xl">
        {children}
      </Text>
    </Stack>
  )
}
