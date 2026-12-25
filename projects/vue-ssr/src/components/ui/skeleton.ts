import { ark } from '@ark-ui/vue/factory'
import { skeleton } from 'styled-system/recipes'
import { parkStyled } from './park'

export const Skeleton = parkStyled(ark.div, skeleton)
export const SkeletonCircle = parkStyled(ark.div, skeleton, { defaultProps: { circle: true } })
