/**
 * Pure cart rules. Every mutation of a cart, whether it comes from a tap in
 * the UI or from an AI tool call, goes through these functions, so the two
 * front doors cannot drift apart.
 */
import type { Catalog } from '../menu/catalog'
import type { MenuItem } from '../menu/schema'
import { DomainError } from '../shared/errors'
import type { Cart, CartLine, CartSelection, LineRequest, StoredCart, StoredLine } from './schema'
import { LineRequestSchema, MAX_CART_LINES, MAX_LINE_QUANTITY } from './schema'

type ResolvedLine = Omit<StoredLine, 'lineId'>

function parseRequest(request: LineRequest) {
  const parsed = LineRequestSchema.safeParse(request)
  if (!parsed.success) {
    throw new DomainError('INVALID_INPUT', 'Invalid line request', { issues: parsed.error.issues.map((i) => i.message) })
  }
  return parsed.data
}

function requireItem(catalog: Catalog, itemId: string): MenuItem {
  const item = catalog.item(itemId)
  if (!item) throw new DomainError('ITEM_NOT_FOUND', `No menu item with id "${itemId}"`, { itemId })
  if (!item.available) throw new DomainError('ITEM_UNAVAILABLE', `${item.name} is not available right now`, { itemId })
  return item
}

/** Validates a request against the catalog and fills in defaults. */
export function resolveLine(catalog: Catalog, request: LineRequest): ResolvedLine {
  const req = parseRequest(request)
  const item = requireItem(catalog, req.itemId)
  const allowed = new Set(item.optionGroupIds)

  for (const groupId of Object.keys(req.selections)) {
    if (!allowed.has(groupId)) {
      throw new DomainError('OPTION_GROUP_NOT_ALLOWED', `${item.name} has no "${groupId}" option`, {
        itemId: item.id,
        groupId,
        allowedGroups: item.optionGroupIds,
      })
    }
  }

  const selections: Record<string, string[]> = {}
  for (const group of catalog.groupsFor(item)) {
    let chosen = [...new Set(req.selections[group.id] ?? [])]
    for (const optionId of chosen) {
      if (!group.options.some((o) => o.id === optionId)) {
        throw new DomainError('OPTION_NOT_FOUND', `"${optionId}" is not a valid ${group.name} option`, {
          groupId: group.id,
          optionId,
          validOptions: group.options.map((o) => o.id),
        })
      }
    }
    if (chosen.length === 0 && req.selections[group.id] === undefined && group.defaultOptionId) {
      chosen = [group.defaultOptionId]
    }
    if (chosen.length > group.maxSelect) {
      throw new DomainError('TOO_MANY_OPTIONS', `Choose at most ${group.maxSelect} for ${group.name}`, {
        groupId: group.id,
        max: group.maxSelect,
      })
    }
    if (chosen.length < group.minSelect) {
      throw new DomainError('REQUIRED_OPTION_MISSING', `${item.name} needs a choice for ${group.name}`, {
        itemId: item.id,
        groupId: group.id,
        validOptions: group.options.map((o) => ({ id: o.id, name: o.name })),
      })
    }
    // Keep option order stable so identical choices compare equal.
    if (chosen.length > 0) selections[group.id] = group.options.filter((o) => chosen.includes(o.id)).map((o) => o.id)
  }

  let spicyPieces: number | undefined
  if (item.spicySplit) {
    spicyPieces = req.spicyPieces ?? 0
    if (spicyPieces > item.spicySplit.pieces) {
      throw new DomainError('INVALID_SPICY_SPLIT', `${item.name} has only ${item.spicySplit.pieces} pieces`, {
        pieces: item.spicySplit.pieces,
      })
    }
  } else if (req.spicyPieces) {
    throw new DomainError('INVALID_SPICY_SPLIT', `${item.name} does not have a spicy split; use the Chicken Type option`, {
      itemId: item.id,
    })
  }

  return { itemId: item.id, quantity: req.quantity, selections, ...(spicyPieces !== undefined ? { spicyPieces } : {}) }
}

function sameChoice(a: ResolvedLine, b: ResolvedLine) {
  return (
    a.itemId === b.itemId &&
    (a.spicyPieces ?? 0) === (b.spicyPieces ?? 0) &&
    JSON.stringify(a.selections) === JSON.stringify(b.selections)
  )
}

function checkQuantity(quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) {
    throw new DomainError('INVALID_QUANTITY', `Quantity must be between 1 and ${MAX_LINE_QUANTITY}`, { quantity })
  }
}

function findLine(lines: StoredLine[], lineId: string): StoredLine {
  const line = lines.find((l) => l.lineId === lineId)
  if (!line) throw new DomainError('LINE_NOT_FOUND', `No cart line with id "${lineId}"`, { lineId })
  return line
}

/** Identical choices merge into one line (quantity adds up). Returns the affected line id. */
export function addLine(
  lines: StoredLine[],
  catalog: Catalog,
  request: LineRequest,
  newLineId: () => string,
): { lines: StoredLine[]; lineId: string } {
  const resolved = resolveLine(catalog, request)
  const existing = lines.find((l) => sameChoice(l, resolved))
  if (existing) {
    const quantity = existing.quantity + resolved.quantity
    checkQuantity(quantity)
    return {
      lines: lines.map((l) => (l === existing ? { ...l, quantity } : l)),
      lineId: existing.lineId,
    }
  }
  if (lines.length >= MAX_CART_LINES) {
    throw new DomainError('CART_FULL', `A cart can hold at most ${MAX_CART_LINES} different items`)
  }
  const lineId = newLineId()
  return { lines: [...lines, { lineId, ...resolved }], lineId }
}

export interface LinePatch {
  quantity?: number
  selections?: Record<string, string[]>
  spicyPieces?: number
}

/** Quantity 0 removes the line. Changing options re-validates and may merge with an identical line. */
export function updateLine(lines: StoredLine[], catalog: Catalog, lineId: string, patch: LinePatch): StoredLine[] {
  const current = findLine(lines, lineId)
  if (patch.quantity === 0) return removeLine(lines, lineId)
  if (patch.quantity !== undefined) checkQuantity(patch.quantity)

  const resolved = resolveLine(catalog, {
    itemId: current.itemId,
    quantity: patch.quantity ?? current.quantity,
    selections: patch.selections ?? current.selections,
    spicyPieces: patch.spicyPieces ?? current.spicyPieces,
  })
  const twin = lines.find((l) => l.lineId !== lineId && sameChoice(l, resolved))
  if (twin) {
    const quantity = twin.quantity + resolved.quantity
    checkQuantity(quantity)
    return lines.filter((l) => l.lineId !== lineId).map((l) => (l === twin ? { ...l, quantity } : l))
  }
  return lines.map((l) => (l.lineId === lineId ? { lineId, ...resolved } : l))
}

export function removeLine(lines: StoredLine[], lineId: string): StoredLine[] {
  findLine(lines, lineId)
  return lines.filter((l) => l.lineId !== lineId)
}

/** Prices one line from the catalog. Returns undefined if the item left the menu. */
export function priceLine(catalog: Catalog, line: StoredLine): CartLine | undefined {
  const item = catalog.item(line.itemId)
  if (!item || !item.available) return undefined
  const selections: CartSelection[] = []
  for (const groupId of item.optionGroupIds) {
    const group = catalog.group(groupId)
    for (const optionId of line.selections[groupId] ?? []) {
      const option = catalog.option(groupId, optionId)
      if (group && option) {
        selections.push({ groupId, groupName: group.name, optionId, optionName: option.name, priceDelta: option.priceDelta })
      }
    }
  }
  const unitPrice = item.price + selections.reduce((sum, s) => sum + s.priceDelta, 0)
  return {
    lineId: line.lineId,
    itemId: item.id,
    name: item.name,
    image: item.image,
    quantity: line.quantity,
    unitBasePrice: item.price,
    selections,
    ...(line.spicyPieces !== undefined ? { spicyPieces: line.spicyPieces } : {}),
    unitPrice,
    lineTotal: unitPrice * line.quantity,
  }
}

export function priceCart(catalog: Catalog, stored: StoredCart): Cart {
  const lines = stored.lines.map((l) => priceLine(catalog, l)).filter((l): l is CartLine => Boolean(l))
  return {
    sessionId: stored.sessionId,
    lines,
    itemCount: lines.reduce((sum, l) => sum + l.quantity, 0),
    total: lines.reduce((sum, l) => sum + l.lineTotal, 0),
    version: stored.version,
    menuVersion: catalog.version,
    updatedAt: stored.updatedAt,
  }
}

export function emptyStoredCart(sessionId: string, now: string): StoredCart {
  return { sessionId, lines: [], version: 0, updatedAt: now }
}
