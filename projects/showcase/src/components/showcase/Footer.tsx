import { HStack } from 'styled-system/jsx'
import { Button, Text } from '@/components/ui'
import { AUTHOR, withUtm } from '@/lib/links'
import links from '@/contract/links.json'

export function Footer() {
  return (
    <HStack gap="1" justify="center" py="6" data-testid="footer">
      <Text textStyle="sm" color="fg.muted">
        Created by {AUTHOR} ·
      </Text>
      <Button asChild variant="plain" size="sm">
        <a href={withUtm(links.author.site.url)}>eduardoac.dev</a>
      </Button>
    </HStack>
  )
}
