import { z } from 'zod'
import type { Centavos } from '../shared/money'

export const MAX_LINE_QUANTITY = 20
export const MAX_CART_LINES = 30

/** What a client (UI tap or AI tool) asks for. Never contains prices. */
export const LineRequestSchema = z.object({
  itemId: z.string().min(1),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  /** groupId -> selected option ids. Omitted groups fall back to their default, if any. */
  selections: z.record(z.string(), z.array(z.string()).max(5)).default({}),
  /** Multi-piece Chickenjoy only: how many pieces are spicy. */
  spicyPieces: z.number().int().min(0).optional(),
})
export type LineRequest = z.input<typeof LineRequestSchema>
export type ParsedLineRequest = z.output<typeof LineRequestSchema>

export interface CartSelection {
  groupId: string
  groupName: string
  optionId: string
  optionName: string
  priceDelta: Centavos
}

/** A validated, priced line. Name and prices are snapshots from the catalog. */
export interface CartLine {
  lineId: string
  itemId: string
  name: string
  image: string | null
  quantity: number
  unitBasePrice: Centavos
  selections: CartSelection[]
  spicyPieces?: number
  /** unitBasePrice + selected option deltas. */
  unitPrice: Centavos
  lineTotal: Centavos
}

export interface Cart {
  sessionId: string
  lines: CartLine[]
  itemCount: number
  total: Centavos
  /** Optimistic-concurrency version; incremented on every write. */
  version: number
  menuVersion: string
  updatedAt: string
}

/** The persisted form: only what the customer chose. Prices are always recomputed. */
export interface StoredLine {
  lineId: string
  itemId: string
  quantity: number
  selections: Record<string, string[]>
  spicyPieces?: number
}

export interface StoredCart {
  sessionId: string
  lines: StoredLine[]
  version: number
  updatedAt: string
}
