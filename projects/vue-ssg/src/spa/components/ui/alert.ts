import { ark } from '@ark-ui/vue/factory'
import { InfoIcon } from 'lucide-vue-next'
import { defineComponent, h } from 'vue'
import { createStyleContext } from 'styled-system/jsx'
import { alert } from 'styled-system/recipes'
import { park } from './park'

const { withProvider, withContext } = createStyleContext(alert)

export const Root = park(withProvider(ark.div, 'root'))
export const Title = park(withContext(ark.h3, 'title'))
export const Description = park(withContext(ark.div, 'description'))
export const Content = park(withContext(ark.div, 'content'))

const StyledIndicator = park(withContext(ark.span, 'indicator'))

/** Same as Park UI's React `Alert.Indicator`: the info icon in the indicator slot. */
export const Indicator = park(
  defineComponent({
    name: 'AlertIndicator',
    inheritAttrs: false,
    setup(_, { attrs }) {
      return () => h(StyledIndicator, attrs, () => h(InfoIcon))
    },
  }),
)
