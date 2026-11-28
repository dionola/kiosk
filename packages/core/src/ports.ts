/**
 * Persistence ports. Services depend on these interfaces; adapters
 * (in-memory for tests/local dev, DynamoDB in AWS) implement them.
 */
import type { StoredCart } from './cart/schema'
import type { Order } from './orders/schema'
import type { ConversationTurn } from './ai/conversation'

export interface CartRepository {
  get(sessionId: string): Promise<StoredCart | null>
  /** Writes only if the stored version equals `expectedVersion`; otherwise throws DomainError('CART_CONFLICT'). */
  save(cart: StoredCart, expectedVersion: number): Promise<void>
  delete(sessionId: string): Promise<void>
}

export interface OrderRepository {
  get(orderId: string): Promise<Order | null>
  /** Throws DomainError('ORDER_CONFLICT') if the order id already exists. */
  create(order: Order): Promise<void>
  /** Monotonic counter used for the short number customers hear at the counter. */
  nextOrderSequence(): Promise<number>
}

export interface ConversationRepository {
  get(sessionId: string): Promise<ConversationTurn[]>
  append(sessionId: string, turns: ConversationTurn[]): Promise<void>
  clear(sessionId: string): Promise<void>
}

export interface RateLimitStore {
  /** Atomically increments the counter for `key` in the current window and returns the new count. */
  increment(key: string, windowSeconds: number): Promise<number>
}

export interface Clock {
  now(): Date
}

export const systemClock: Clock = { now: () => new Date() }
