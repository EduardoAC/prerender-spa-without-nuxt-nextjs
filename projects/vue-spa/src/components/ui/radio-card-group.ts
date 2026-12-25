import { RadioGroup } from '@ark-ui/vue/radio-group'
import { createStyleContext } from 'styled-system/jsx'
import { radioCardGroup } from 'styled-system/recipes'
import { park } from './park'

const { withProvider, withContext } = createStyleContext(radioCardGroup)

export const Root = park(withProvider(RadioGroup.Root, 'root'))
// Panda's Vue `styled()` keeps `modelValue` for native inputs only, so a
// controlled group uses `useRadioGroup` + RootProvider (`:value="api"`).
export const RootProvider = park(withProvider(RadioGroup.RootProvider, 'root'))
export const Indicator = park(withContext(RadioGroup.Indicator, 'indicator'))
export const Item = park(withContext(RadioGroup.Item, 'item'))
export const ItemControl = park(withContext(RadioGroup.ItemControl, 'itemControl'))
export const ItemText = park(withContext(RadioGroup.ItemText, 'itemText'))
export const Label = park(withContext(RadioGroup.Label, 'label'))
export const ItemHiddenInput = park(RadioGroup.ItemHiddenInput)
export { useRadioGroup } from '@ark-ui/vue/radio-group'
