import { type FormEvent, type ReactNode, useState } from 'react'
import { Stack } from 'styled-system/jsx'
import { useTranslation } from 'react-i18next'
import type { CheckoutMethod, CheckoutModel } from '../checkout/types'
import { Alert, Button, Field, Input } from '../ui'

export function AmountForm({ method, model, children }: { method: CheckoutMethod; model: CheckoutModel; children?: ReactNode }) {
  const { t } = useTranslation()
  const [amount, setAmount] = useState('')
  const [touched, setTouched] = useState(false)
  const [sent, setSent] = useState<string | null>(null)

  const value = Number(amount.replace(',', '.'))
  const isInvalid = (touchedNow: boolean) => touchedNow && (!amount || !Number.isFinite(value) || value < method.min || value > method.max)
  const invalid = isInvalid(touched)

  function submit(event: FormEvent) {
    event.preventDefault()
    setTouched(true)
    if (isInvalid(true)) return
    // Demo only: no payment is made.
    setSent(model.formatMoney(value))
  }

  return (
    <form noValidate data-testid={`form-${method.id}`} onSubmit={submit}>
      <Stack gap="5">
        {children}
        <Field.Root invalid={invalid}>
          <Field.Label>
            {t('amount.label')} ({model.currency})
          </Field.Label>
          <Input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value)
              setSent(null)
            }}
          />
          <Field.HelperText>{t('amount.helper', { min: model.formatMoney(method.min), max: model.formatMoney(method.max) })}</Field.HelperText>
        </Field.Root>
        <Button type="submit" size="lg" width="full" data-testid="submit">
          {t(`submit.${model.journey}`)}
        </Button>
        {sent && (
          <Alert.Root data-testid="sent">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t('status.sent')}</Alert.Title>
              <Alert.Description>{sent}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}
      </Stack>
    </form>
  )
}
