import { getContainer } from '@/lib/server/container'
import { json, requireSession, route } from '@/lib/server/http'

export const GET = route(async (request: Request) => {
  return json(await getContainer().cart.get(requireSession(request)))
})

export const DELETE = route(async (request: Request) => {
  return json(await getContainer().cart.clear(requireSession(request)))
})
