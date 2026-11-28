import { LineRequestSchema } from '@kiosk/core'
import { getContainer } from '@/lib/server/container'
import { json, parseBody, requireSession, route } from '@/lib/server/http'

export const POST = route(async (request: Request) => {
  const sessionId = requireSession(request)
  const body = await parseBody(request, LineRequestSchema)
  return json(await getContainer().cart.addLine(sessionId, body), { status: 201 })
})
