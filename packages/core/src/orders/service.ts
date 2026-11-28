import type { Catalog } from '../menu/catalog'
import type { CartRepository, Clock, OrderRepository } from '../ports'
import { systemClock } from '../ports'
import { DomainError, isDomainError } from '../shared/errors'
import { priceCart } from '../cart/operations'
import type { Order, OrderType } from './schema'

export interface OrderServiceDeps {
  carts: CartRepository
  orders: OrderRepository
  catalog: Catalog
  clock?: Clock
}

export function displayOrderNumber(sequence: number): number {
  return 100 + ((sequence - 1) % 900)
}

/**
 * Turns the server-side cart into an order. Prices come from the catalog, never
 * from the client. Placing the same orderId twice returns the first order.
 */
export class OrderService {
  private readonly clock: Clock

  constructor(private readonly deps: OrderServiceDeps) {
    this.clock = deps.clock ?? systemClock
  }

  async place(input: { sessionId: string; orderId: string; orderType: OrderType }): Promise<Order> {
    const existing = await this.deps.orders.get(input.orderId)
    if (existing) return this.replay(existing, input.sessionId)

    const stored = await this.deps.carts.get(input.sessionId)
    if (!stored || stored.lines.length === 0) throw new DomainError('CART_EMPTY', 'The cart is empty')
    const cart = priceCart(this.deps.catalog, stored)
    if (cart.lines.length === 0) throw new DomainError('CART_EMPTY', 'None of the items in the cart are available')

    const order: Order = {
      orderId: input.orderId,
      orderNumber: displayOrderNumber(await this.deps.orders.nextOrderSequence()),
      sessionId: input.sessionId,
      orderType: input.orderType,
      status: 'placed',
      lines: cart.lines,
      itemCount: cart.itemCount,
      total: cart.total,
      menuVersion: cart.menuVersion,
      createdAt: this.clock.now().toISOString(),
    }

    try {
      await this.deps.orders.create(order)
    } catch (error) {
      if (isDomainError(error) && error.code === 'ORDER_CONFLICT') {
        const winner = await this.deps.orders.get(input.orderId)
        if (winner) return this.replay(winner, input.sessionId)
      }
      throw error
    }
    await this.deps.carts.delete(input.sessionId)
    return order
  }

  async get(orderId: string, sessionId: string): Promise<Order | null> {
    const order = await this.deps.orders.get(orderId)
    return order && order.sessionId === sessionId ? order : null
  }

  private async replay(order: Order, sessionId: string): Promise<Order> {
    if (order.sessionId !== sessionId) throw new DomainError('ORDER_CONFLICT', 'Order id already used')
    // A retry after a crash between "create order" and "clear cart" finishes the job.
    await this.deps.carts.delete(sessionId)
    return order
  }
}
