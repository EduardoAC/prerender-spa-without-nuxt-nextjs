import { ark } from '@ark-ui/vue/factory'
import { createStyleContext } from 'styled-system/jsx'
import { card } from 'styled-system/recipes'
import { park } from './park'

const { withProvider, withContext } = createStyleContext(card)

export const Root = park(withProvider(ark.div, 'root'))
export const Header = park(withContext(ark.div, 'header'))
export const Body = park(withContext(ark.div, 'body'))
export const Footer = park(withContext(ark.div, 'footer'))
export const Title = park(withContext(ark.h3, 'title'))
export const Description = park(withContext(ark.div, 'description'))
