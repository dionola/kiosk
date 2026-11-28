import type { Catalog } from '../menu/catalog'
import type { CartRepository, Clock } from '../ports'
import { systemClock } from '../ports'
import { DomainError, isDomainError } from '../shared/errors'
import { newId } from '../shared/ids'
import type { LinePatch } from './operations'
import { addLine, emptyStoredCart, priceCart, removeLine, updateLine } from './operations'
import type { Cart, LineRequest, StoredLine } from './schema'

const MAX_ATTEMPTS = 3

export interface CartServiceDeps {
  carts: CartRepository
  catalog: Catalog
  clock?: Clock
  newLineId?: () => string
}

/**
 * The only way to read or change a cart. Writes use optimistic concurrency so a
 * UI tap and an AI tool call arriving at the same time cannot overwrite each other.
 */
export class CartService {
  private readonly clock: Clock
  private readonly newLineId: () => string

  constructor(private readonly deps: CartServiceDeps) {
    this.clock = deps.clock ?? systemClock
    this.newLineId = deps.newLineId ?? newId
  }

  async get(sessionId: string): Promise<Cart> {
    const stored = await this.deps.carts.get(sessionId)
    return priceCart(this.deps.catalog, stored ?? emptyStoredCart(sessionId, this.clock.now().toISOString()))
  }

  async addLine(sessionId: string, request: LineRequest): Promise<{ cart: Cart; lineId: string }> {
    let lineId = ''
    const cart = await this.mutate(sessionId, (lines) => {
      const result = addLine(lines, this.deps.catalog, request, this.newLineId)
      lineId = result.lineId
      return result.lines
    })
    return { cart, lineId }
  }

  updateLine(sessionId: string, lineId: string, patch: LinePatch): Promise<Cart> {
    return this.mutate(sessionId, (lines) => updateLine(lines, this.deps.catalog, lineId, patch))
  }

  removeLine(sessionId: string, lineId: string): Promise<Cart> {
    return this.mutate(sessionId, (lines) => removeLine(lines, lineId))
  }

  clear(sessionId: string): Promise<Cart> {
    return this.mutate(sessionId, () => [])
  }

  private async mutate(sessionId: string, change: (lines: StoredLine[]) => StoredLine[]): Promise<Cart> {
    for (let attempt = 1; ; attempt++) {
      const now = this.clock.now().toISOString()
      const stored = (await this.deps.carts.get(sessionId)) ?? emptyStoredCart(sessionId, now)
      const next = { sessionId, lines: change(stored.lines), version: stored.version + 1, updatedAt: now }
      try {
        await this.deps.carts.save(next, stored.version)
        return priceCart(this.deps.catalog, next)
      } catch (error) {
        if (!(isDomainError(error) && error.code === 'CART_CONFLICT') || attempt >= MAX_ATTEMPTS) throw error
      }
    }
  }
}

export { DomainError }
