import { CartService } from '../src/cart/service'
import { MemoryCartRepository, MemoryConversationRepository, MemoryOrderRepository } from '../src/adapters/memory'
import { loadCatalog } from '../src/menu/load'
import { Catalog } from '../src/menu/catalog'
import type { Clock } from '../src/ports'

export const catalog = loadCatalog()

export const ITEMS = {
  oneChickenjoy: '1-pc-chickenjoy', // groups: chicken-type (default regular), add-drink, add-fries
  twoChickenjoy: '2-pc-chickenjoy', // spicy split up to 2
  yumburger: 'yumburger', // groups: add-drink, add-fries
  kiddieMeal: '1-pc-chickenjoy-kiddie-meal', // groups: choose-drink (required, no default), upsize-drink
  gravy: 'extra-chickenjoy-gravy', // no groups
} as const

export const SESSION = 'session_test_0123456789'
export const OTHER_SESSION = 'session_other_0123456789'

export function fixedClock(iso = '2026-11-28T10:00:00.000Z'): Clock & { set(iso: string): void } {
  let now = new Date(iso)
  return { now: () => now, set: (next: string) => (now = new Date(next)) }
}

export function sequentialIds(prefix = 'line') {
  let n = 0
  return () => `${prefix}-${++n}`
}

export function setup() {
  const carts = new MemoryCartRepository()
  const orders = new MemoryOrderRepository()
  const conversations = new MemoryConversationRepository()
  const clock = fixedClock()
  const cart = new CartService({ carts, catalog, clock, newLineId: sequentialIds() })
  return { carts, orders, conversations, clock, cart, catalog }
}

/** A catalog copy with one item marked unavailable. */
export function catalogWithUnavailable(itemId: string) {
  const menu = structuredClone(catalog.menu)
  const item = menu.items.find((i) => i.id === itemId)!
  item.available = false
  return new Catalog(menu)
}
