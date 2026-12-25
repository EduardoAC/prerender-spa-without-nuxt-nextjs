import { Card } from '../ui'
import type { CheckoutModel } from './types'

export function BankAccountSection({ model }: { model: CheckoutModel }) {
  const account = model.bankAccount
  return (
    <Card.Root data-testid="bank-account" data-state={account.kind}>
      <Card.Header>
        <Card.Title>{model.t('bankAccount.title')}</Card.Title>
        {/*
          Default states: without a session we don't know whether there is a
          saved account. Say "checking", never "no saved bank account", or a
          prerendered page would tell every customer they have none.
        */}
        {account.kind === 'unknown' ? (
          <Card.Description aria-busy="true">{model.t('bankAccount.checking')}</Card.Description>
        ) : account.kind === 'none' ? (
          <Card.Description>
            {model.t('bankAccount.empty')}. {model.t('bankAccount.emptyHint')}
          </Card.Description>
        ) : (
          <Card.Description>{account.label}</Card.Description>
        )}
      </Card.Header>
    </Card.Root>
  )
}
