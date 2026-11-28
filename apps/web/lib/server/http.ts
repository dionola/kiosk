import 'server-only'
import { createHash } from 'node:crypto'
import { DomainError, isDomainError, isValidSessionId } from '@kiosk/core/server'
import type { DomainErrorCode } from '@kiosk/core/server'
import { NextResponse } from 'next/server'
import type { z } from 'zod'

export const SESSION_HEADER = 'x-kiosk-session'

const STATUS: Partial<Record<DomainErrorCode, number>> = {
  ITEM_NOT_FOUND: 404,
  LINE_NOT_FOUND: 404,
  CART_CONFLICT: 409,
  ORDER_CONFLICT: 409,
  CART_EMPTY: 409,
  RATE_LIMITED: 429,
}

export function json<T>(body: T, init?: ResponseInit) {
  return NextResponse.json(body, { ...init, headers: { 'Cache-Control': 'no-store', ...init?.headers } })
}

export function errorResponse(error: unknown) {
  if (isDomainError(error)) {
    const status = STATUS[error.code] ?? 400
    const retryAfter = error.details?.retryAfterSeconds
    return json({ error: error.toJSON() }, { status, ...(retryAfter ? { headers: { 'Retry-After': String(retryAfter) } } : {}) })
  }
  console.error('unhandled API error', error)
  return json({ error: { code: 'INTERNAL', message: 'Something went wrong' } }, { status: 500 })
}

export function requireSession(request: Request): string {
  const sessionId = request.headers.get(SESSION_HEADER)
  if (!isValidSessionId(sessionId)) throw new DomainError('INVALID_INPUT', `Missing or invalid ${SESSION_HEADER} header`)
  return sessionId
}

export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new DomainError('INVALID_INPUT', 'Request body must be JSON')
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw new DomainError('INVALID_INPUT', 'Invalid request body', {
      issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
    })
  }
  return parsed.data
}

/** A hashed client identifier for rate limiting; raw IPs are never stored. */
export function clientKey(request: Request): string {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'unknown'
  return createHash('sha256').update(ip).digest('hex').slice(0, 16)
}

/** Wraps a route handler with uniform error handling. */
export function route<Args extends unknown[]>(handler: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args)
    } catch (error) {
      return errorResponse(error)
    }
  }
}
