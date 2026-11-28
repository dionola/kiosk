import { PlaceOrderSchema } from '@kiosk/core'
import { getContainer } from '@/lib/server/container'
import { json, parseBody, requireSession, route } from '@/lib/server/http'

/** The body carries no prices or items: the order is built from the server-side cart. */
export const POST = route(async (request: Request) => {
  const sessionId = requireSession(request)
  const { orderId, orderType } = await parseBody(request, PlaceOrderSchema)
  const order = await getContainer().orders.place({ sessionId, orderId, orderType })
  return json(order, { status: 201 })
})
