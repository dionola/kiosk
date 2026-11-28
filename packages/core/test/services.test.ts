import { describe, expect, it } from 'vitest'
import { MemoryCartRepository, MemoryRateLimitStore } from '../src/adapters/memory'
import { CartService } from '../src/cart/service'
import { displayOrderNumber, OrderService } from '../src/orders/service'
import { RateLimiter } from '../src/ratelimit/service'
import type { StoredCart } from '../src/cart/schema'
import { DomainError } from '../src/shared/errors'
import { catalog, fixedClock, ITEMS, OTHER_SESSION, SESSION, setup } from './fixtures'

const ORDER_ID = '0b6f3c2e-8a1d-4c55-9a7e-2f1d3b4c5d6e'

class FlakyCarts extends MemoryCartRepository {
  conflictsLeft: number
  constructor(conflicts: number) {
    super()
    this.conflictsLeft = conflicts
  }
  override async save(cart: StoredCart, expectedVersion: number) {
    if (this.conflictsLeft-- > 0) throw new DomainError('CART_CONFLICT', 'simulated')
    return super.save(cart, expectedVersion)
  }
}

describe('CartService', () => {
  it('returns an empty cart for a new session', async () => {
    const { cart } = setup()
    expect(await cart.get(SESSION)).toMatchObject({ lines: [], total: 0, version: 0 })
  })

  it('persists changes and bumps the version', async () => {
    const { cart } = setup()
    const { cart: after } = await cart.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 1 })
    expect(after.version).toBe(1)
    expect((await cart.get(SESSION)).lines).toHaveLength(1)
    expect((await cart.get(OTHER_SESSION)).lines).toHaveLength(0)
  })

  it('retries on a concurrent write', async () => {
    const service = new CartService({ carts: new FlakyCarts(2), catalog })
    const { cart } = await service.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 1 })
    expect(cart.lines).toHaveLength(1)
  })

  it('gives up after repeated conflicts', async () => {
    const service = new CartService({ carts: new FlakyCarts(5), catalog })
    await expect(service.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 1 })).rejects.toMatchObject({ code: 'CART_CONFLICT' })
  })
})

describe('OrderService', () => {
  function orderSetup() {
    const s = setup()
    return { ...s, service: new OrderService({ carts: s.carts, orders: s.orders, catalog, clock: fixedClock() }) }
  }

  it('creates an order priced by the server and clears the cart', async () => {
    const { cart, service } = orderSetup()
    await cart.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 2, selections: { 'add-fries': ['regular-fries'] } })
    const order = await service.place({ sessionId: SESSION, orderId: ORDER_ID, orderType: 'dine-in' })
    expect(order).toMatchObject({ total: 2 * (4600 + 4000), itemCount: 2, orderNumber: 100, status: 'placed', orderType: 'dine-in' })
    expect((await cart.get(SESSION)).lines).toEqual([])
  })

  it('refuses an empty cart', async () => {
    const { service } = orderSetup()
    await expect(service.place({ sessionId: SESSION, orderId: ORDER_ID, orderType: 'take-out' })).rejects.toMatchObject({
      code: 'CART_EMPTY',
    })
  })

  it('is idempotent: retrying the same orderId returns the same order', async () => {
    const { cart, service, orders } = orderSetup()
    await cart.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 1 })
    const first = await service.place({ sessionId: SESSION, orderId: ORDER_ID, orderType: 'dine-in' })
    const second = await service.place({ sessionId: SESSION, orderId: ORDER_ID, orderType: 'dine-in' })
    expect(second).toEqual(first)
    expect(orders.orders.size).toBe(1)
  })

  it('does not let another session reuse an order id', async () => {
    const { cart, service } = orderSetup()
    await cart.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 1 })
    await service.place({ sessionId: SESSION, orderId: ORDER_ID, orderType: 'dine-in' })
    await expect(service.place({ sessionId: OTHER_SESSION, orderId: ORDER_ID, orderType: 'dine-in' })).rejects.toMatchObject({
      code: 'ORDER_CONFLICT',
    })
    expect(await service.get(ORDER_ID, OTHER_SESSION)).toBeNull()
  })

  it('cycles order numbers through 100–999', () => {
    expect(displayOrderNumber(1)).toBe(100)
    expect(displayOrderNumber(900)).toBe(999)
    expect(displayOrderNumber(901)).toBe(100)
  })
})

describe('RateLimiter', () => {
  it('allows up to the limit within a window, then rejects', async () => {
    const clock = fixedClock('2026-11-28T10:00:00Z')
    const limiter = new RateLimiter(new MemoryRateLimitStore(), clock)
    const rule = { name: 'test', limit: 2, windowSeconds: 60, key: 'abc' }
    await limiter.check([rule])
    await limiter.check([rule])
    await expect(limiter.check([rule])).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    clock.set('2026-11-28T10:01:00Z')
    await expect(limiter.check([rule])).resolves.toBeUndefined()
  })
})
