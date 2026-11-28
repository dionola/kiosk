/** In-memory adapters for unit tests and `pnpm dev` without AWS. Not for production. */
import type { StoredCart } from '../cart/schema'
import type { Order } from '../orders/schema'
import type { ConversationTurn } from '../ai/conversation'
import type { CartRepository, ConversationRepository, OrderRepository, RateLimitStore } from '../ports'
import { DomainError } from '../shared/errors'

const clone = <T>(value: T): T => structuredClone(value)

export class MemoryCartRepository implements CartRepository {
  readonly carts = new Map<string, StoredCart>()

  async get(sessionId: string) {
    const cart = this.carts.get(sessionId)
    return cart ? clone(cart) : null
  }

  async save(cart: StoredCart, expectedVersion: number) {
    const current = this.carts.get(cart.sessionId)?.version ?? 0
    if (current !== expectedVersion) throw new DomainError('CART_CONFLICT', 'Cart was changed concurrently')
    this.carts.set(cart.sessionId, clone(cart))
  }

  async delete(sessionId: string) {
    this.carts.delete(sessionId)
  }
}

export class MemoryOrderRepository implements OrderRepository {
  readonly orders = new Map<string, Order>()
  private sequence = 0

  async get(orderId: string) {
    const order = this.orders.get(orderId)
    return order ? clone(order) : null
  }

  async create(order: Order) {
    if (this.orders.has(order.orderId)) throw new DomainError('ORDER_CONFLICT', 'Order already exists')
    this.orders.set(order.orderId, clone(order))
  }

  async nextOrderSequence() {
    return ++this.sequence
  }
}

export class MemoryConversationRepository implements ConversationRepository {
  readonly conversations = new Map<string, ConversationTurn[]>()

  async get(sessionId: string) {
    return clone(this.conversations.get(sessionId) ?? [])
  }

  async append(sessionId: string, turns: ConversationTurn[]) {
    this.conversations.set(sessionId, [...(this.conversations.get(sessionId) ?? []), ...clone(turns)].slice(-40))
  }

  async clear(sessionId: string) {
    this.conversations.delete(sessionId)
  }
}

export class MemoryRateLimitStore implements RateLimitStore {
  readonly counts = new Map<string, number>()

  async increment(key: string) {
    const next = (this.counts.get(key) ?? 0) + 1
    this.counts.set(key, next)
    return next
  }
}
