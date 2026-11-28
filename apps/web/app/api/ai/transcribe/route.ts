import { DomainError, MAX_CLIP_SECONDS, PCM_SAMPLE_RATE } from '@kiosk/core/server'
import { getContainer } from '@/lib/server/container'
import { clientKey, json, requireSession, route } from '@/lib/server/http'

export const runtime = 'nodejs'

const VOICE_LIMITS = {
  perSessionPerHour: { name: 'voice-session-hour', limit: 30, windowSeconds: 3600 },
  perClientPerHour: { name: 'voice-client-hour', limit: 60, windowSeconds: 3600 },
  globalPerDay: { name: 'voice-global-day', limit: 600, windowSeconds: 86400 },
}

/** Body: raw 16 kHz mono 16-bit little-endian PCM (the browser converts the recording). */
export const POST = route(async (request: Request) => {
  const sessionId = requireSession(request)
  const { transcriber, rateLimiter } = getContainer()
  if (!transcriber) return json({ error: { code: 'VOICE_DISABLED', message: 'Voice ordering is turned off' } }, { status: 503 })

  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > PCM_SAMPLE_RATE * 2 * MAX_CLIP_SECONDS) {
    throw new DomainError('INVALID_INPUT', `Audio clips are limited to ${MAX_CLIP_SECONDS} seconds`)
  }

  await rateLimiter.check([
    { ...VOICE_LIMITS.perSessionPerHour, key: sessionId },
    { ...VOICE_LIMITS.perClientPerHour, key: clientKey(request) },
    { ...VOICE_LIMITS.globalPerDay, key: 'all' },
  ])

  const pcm = new Uint8Array(await request.arrayBuffer())
  return json({ text: await transcriber.transcribe(pcm) })
})
