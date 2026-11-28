import { AI_RATE_LIMITS, MAX_USER_MESSAGE_CHARS } from '@kiosk/core/server'
import { z } from 'zod'
import { getContainer } from '@/lib/server/container'
import { clientKey, json, parseBody, requireSession, route } from '@/lib/server/http'

const ChatSchema = z.object({ message: z.string().trim().min(1).max(MAX_USER_MESSAGE_CHARS) })

function aiUnavailable() {
  return json({ error: { code: 'AI_DISABLED', message: 'The AI assistant is turned off' } }, { status: 503 })
}

export const GET = route(async (request: Request) => {
  const sessionId = requireSession(request)
  return json({ turns: await getContainer().repos.conversations.get(sessionId) })
})

export const POST = route(async (request: Request) => {
  const sessionId = requireSession(request)
  const { agent, rateLimiter } = getContainer()
  if (!agent) return aiUnavailable()
  const { message } = await parseBody(request, ChatSchema)

  await rateLimiter.check([
    { ...AI_RATE_LIMITS.perSessionPerHour, key: sessionId },
    { ...AI_RATE_LIMITS.perClientPerHour, key: clientKey(request) },
    { ...AI_RATE_LIMITS.globalPerDay, key: 'all' },
  ])

  const result = await agent.respond(sessionId, message)
  return json({ reply: result.reply, cart: result.cart, toolCalls: result.toolCalls, degraded: result.degraded })
})

export const DELETE = route(async (request: Request) => {
  const sessionId = requireSession(request)
  await getContainer().repos.conversations.clear(sessionId)
  return new Response(null, { status: 204 })
})
