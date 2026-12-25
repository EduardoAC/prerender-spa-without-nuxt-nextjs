import { Stack } from 'styled-system/jsx'
import { useTranslation } from 'react-i18next'
import { Card, Skeleton } from '../ui'
import type { CheckoutModel } from './types'

export function PlayerCard({ model }: { model: CheckoutModel }) {
  const { t } = useTranslation()
  return (
    <Card.Root data-testid="player-card" data-state={model.player ? 'live' : 'placeholder'}>
      <Card.Header>
        {model.player ? (
          <>
            <Card.Title>{model.player.name}</Card.Title>
            <Card.Description>
              {t('player.balance')}: {model.formatMoney(model.player.balance)}
            </Card.Description>
          </>
        ) : (
          // Neutral, session-dependent placeholder: never a made-up player.
          <Stack gap="2" aria-busy="true" aria-label={t('player.placeholder')}>
            <Skeleton height="6" width="40" />
            <Skeleton height="5" width="56" />
          </Stack>
        )}
      </Card.Header>
    </Card.Root>
  )
}
