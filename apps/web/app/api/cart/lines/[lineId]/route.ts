import { z } from 'zod'
import { getContainer } from '@/lib/server/container'
import { json, parseBody, requireSession, route } from '@/lib/server/http'

const PatchSchema = z
  .object({
    quantity: z.number().int().min(0).optional(),
    selections: z.record(z.string(), z.array(z.string()).max(5)).optional(),
    spicyPieces: z.number().int().min(0).optional(),
  })
  .refine((p) => p.quantity !== undefined || p.selections !== undefined || p.spicyPieces !== undefined, 'Nothing to update')

type Params = { params: Promise<{ lineId: string }> }

export const PATCH = route(async (request: Request, { params }: Params) => {
  const sessionId = requireSession(request)
  const patch = await parseBody(request, PatchSchema)
  return json(await getContainer().cart.updateLine(sessionId, (await params).lineId, patch))
})

export const DELETE = route(async (request: Request, { params }: Params) => {
  return json(await getContainer().cart.removeLine(requireSession(request), (await params).lineId))
})
