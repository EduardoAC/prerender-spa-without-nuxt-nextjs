import { Field } from '@ark-ui/vue/field'
import { createStyleContext } from 'styled-system/jsx'
import { field } from 'styled-system/recipes'
import { park } from './park'

const { withProvider, withContext } = createStyleContext(field)

export const Root = park(withProvider(Field.Root, 'root'))
export const ErrorText = park(withContext(Field.ErrorText, 'errorText'))
export const HelperText = park(withContext(Field.HelperText, 'helperText'))
export const Label = park(withContext(Field.Label, 'label'))
export const RequiredIndicator = park(withContext(Field.RequiredIndicator, 'requiredIndicator'))
