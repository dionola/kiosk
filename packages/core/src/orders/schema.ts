import { z } from 'zod'
import type { CartLine } from '../cart/schema'
import type { Centavos } from '../shared/money'

export const OrderTypeSchema = z.enum(['dine-in', 'take-out'])
export type OrderType = z.infer<typeof OrderTypeSchema>

export const PlaceOrderSchema = z.object({
  /** Client-generated UUID; doubles as the idempotency key. */
  orderId: z.string().uuid(),
  orderType: OrderTypeSchema,
})

export interface Order {
  orderId: string
  /** Short number called out at the counter (100–999, wraps around). */
  orderNumber: number
  sessionId: string
  orderType: OrderType
  status: 'placed'
  /** Snapshot of the priced cart at the time of ordering. */
  lines: CartLine[]
  itemCount: number
  total: Centavos
  menuVersion: string
  createdAt: string
}
