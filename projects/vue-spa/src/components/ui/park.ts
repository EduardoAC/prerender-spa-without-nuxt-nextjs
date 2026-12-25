// Park UI ships React and Solid components only. For Vue, these wrappers
// apply the same Park UI recipes to the Ark UI Vue parts with Panda's own
// Vue runtime (`styled`, `createStyleContext`), exactly like the React files.
//
// Panda's generated Vue types for those helpers don't survive vue-tsc (they
// reject valid props), so each wrapper is cast to this loose component type.
// The runtime is untouched: variants and style props work as in React.
import type { DefineComponent } from 'vue'

// biome-ignore lint: a loose prop bag on purpose
export type ParkComponent = DefineComponent<Record<string, any>>

export const park = (component: unknown) => component as ParkComponent

import { styled } from 'styled-system/jsx'

/** Panda's Vue `styled(component, recipe)`, typed loosely (see above). */
export const parkStyled = styled as unknown as (component: unknown, recipe: unknown, options?: unknown) => ParkComponent
