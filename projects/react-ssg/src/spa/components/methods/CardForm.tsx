import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { mountCardField } from '../../sdk/card-sdk'
import type { MethodFormProps } from '../checkout/types'
import { Card, Text } from '../ui'
import { AmountForm } from './AmountForm'

export default function CardForm({ method, model, onReady }: MethodFormProps) {
  const { t } = useTranslation()
  const fieldElement = useRef<HTMLDivElement>(null)

  // The card SDK only exists in the browser: it is mounted here, after render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount once
  useEffect(() => {
    const field = fieldElement.current ? mountCardField(fieldElement.current) : null
    onReady?.()
    return () => field?.destroy()
  }, [])

  return (
    <AmountForm method={method} model={model}>
      <Card.Root variant="subtle" data-testid="card-field">
        <Card.Body>
          <div ref={fieldElement}>
            <Text textStyle="sm" color="fg.muted">
              {t('card.secure')}
            </Text>
          </div>
        </Card.Body>
      </Card.Root>
    </AmountForm>
  )
}
