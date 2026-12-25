import type { CheckoutMethod, CheckoutModel } from '../checkout/types'

/** Props every method form receives. Each form emits `ready` once it is mounted and usable. */
export interface MethodFormProps {
  method: CheckoutMethod
  model: CheckoutModel
}
