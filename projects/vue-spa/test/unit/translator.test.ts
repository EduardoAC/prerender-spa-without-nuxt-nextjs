import { expect, test } from 'vitest'
import messages from '../../fixtures/i18n/pt-BR.json'
import { createMoneyFormatter, createTranslator } from '../../src/services/translator'

test('translates with variables and falls back to the key', () => {
  const t = createTranslator(messages)
  expect(t('amount.helper', { min: 'A', max: 'B' })).toBe('Entre A e B')
  expect(t('missing.key')).toBe('missing.key')
  expect(createTranslator(null)('brand')).toBe('brand')
})

test('formats money for the locale', () => {
  expect(createMoneyFormatter('pt-BR', 'BRL')(250)).toBe('R$\u00a0250,00')
})
