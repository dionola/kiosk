import type { Clock, RateLimitStore } from '../ports'
import { systemClock } from '../ports'
import { DomainError } from '../shared/errors'

export interface RateLimitRule {
  name: string
  limit: number
  windowSeconds: number
}

/** Fixed-window counters. Cheap enough to check on every AI request. */
export class RateLimiter {
  constructor(
    private readonly store: RateLimitStore,
    private readonly clock: Clock = systemClock,
  ) {}

  async check(rules: Array<RateLimitRule & { key: string }>): Promise<void> {
    for (const rule of rules) {
      const window = Math.floor(this.clock.now().getTime() / 1000 / rule.windowSeconds)
      const count = await this.store.increment(`${rule.name}#${rule.key}#${window}`, rule.windowSeconds)
      if (count > rule.limit) {
        throw new DomainError('RATE_LIMITED', 'Too many requests, please try again in a little while', {
          rule: rule.name,
          retryAfterSeconds: rule.windowSeconds,
        })
      }
    }
  }
}

export const AI_RATE_LIMITS = {
  perSessionPerHour: { name: 'ai-session-hour', limit: 40, windowSeconds: 3600 },
  perClientPerHour: { name: 'ai-client-hour', limit: 120, windowSeconds: 3600 },
  globalPerDay: { name: 'ai-global-day', limit: 2000, windowSeconds: 86400 },
} satisfies Record<string, RateLimitRule>
