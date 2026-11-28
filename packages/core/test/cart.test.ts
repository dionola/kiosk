import { describe, expect, it } from 'vitest'
import { addLine, priceCart, removeLine, resolveLine, updateLine } from '../src/cart/operations'
import { MAX_CART_LINES } from '../src/cart/schema'
import type { StoredLine } from '../src/cart/schema'
import { DomainError } from '../src/shared/errors'
import { catalog, catalogWithUnavailable, ITEMS, sequentialIds } from './fixtures'

function expectCode(fn: () => unknown, code: string) {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError)
    expect((error as DomainError).code).toBe(code)
    return error as DomainError
  }
  throw new Error(`expected ${code}`)
}

const add = (lines: StoredLine[], req: Parameters<typeof addLine>[2], ids = sequentialIds()) => addLine(lines, catalog, req, ids)

describe('resolveLine', () => {
  it('applies defaults for required groups the customer did not mention', () => {
    expect(resolveLine(catalog, { itemId: ITEMS.oneChickenjoy, quantity: 1 }).selections).toEqual({
      'chicken-type': ['regular-chickenjoy'],
    })
  })

  it('keeps explicit choices and validates them', () => {
    const line = resolveLine(catalog, {
      itemId: ITEMS.oneChickenjoy,
      quantity: 2,
      selections: { 'chicken-type': ['spicy-chickenjoy'], 'add-drink': ['pineapple-juice'] },
    })
    expect(line.selections).toEqual({ 'chicken-type': ['spicy-chickenjoy'], 'add-drink': ['pineapple-juice'] })
  })

  it('rejects unknown items', () => {
    expectCode(() => resolveLine(catalog, { itemId: 'large-burger', quantity: 1 }), 'ITEM_NOT_FOUND')
  })

  it('rejects unavailable items', () => {
    expectCode(() => resolveLine(catalogWithUnavailable(ITEMS.yumburger), { itemId: ITEMS.yumburger, quantity: 1 }), 'ITEM_UNAVAILABLE')
  })

  it('rejects options the item does not offer, and lists what it does offer', () => {
    const error = expectCode(
      () => resolveLine(catalog, { itemId: ITEMS.gravy, quantity: 1, selections: { 'add-drink': ['coke-regular'] } }),
      'OPTION_GROUP_NOT_ALLOWED',
    )
    expect(error.details?.allowedGroups).toEqual([])
  })

  it('rejects invented option ids (no more free "custom_" extras)', () => {
    const error = expectCode(
      () => resolveLine(catalog, { itemId: ITEMS.yumburger, quantity: 1, selections: { 'add-drink': ['large-pineapple-juice'] } }),
      'OPTION_NOT_FOUND',
    )
    expect(error.details?.validOptions).toContain('pineapple-juice')
  })

  it('requires a choice for required groups without a default', () => {
    const error = expectCode(() => resolveLine(catalog, { itemId: ITEMS.kiddieMeal, quantity: 1 }), 'REQUIRED_OPTION_MISSING')
    expect(error.details?.groupId).toBe('choose-drink')
  })

  it('does not apply a default when the customer explicitly cleared a required group', () => {
    expectCode(
      () => resolveLine(catalog, { itemId: ITEMS.oneChickenjoy, quantity: 1, selections: { 'chicken-type': [] } }),
      'REQUIRED_OPTION_MISSING',
    )
  })

  it('enforces maxSelect', () => {
    expectCode(
      () =>
        resolveLine(catalog, { itemId: ITEMS.yumburger, quantity: 1, selections: { 'add-drink': ['coke-regular', 'pineapple-juice'] } }),
      'TOO_MANY_OPTIONS',
    )
  })

  it('validates the spicy split against the number of pieces', () => {
    expect(resolveLine(catalog, { itemId: ITEMS.twoChickenjoy, quantity: 1, spicyPieces: 1 }).spicyPieces).toBe(1)
    expect(resolveLine(catalog, { itemId: ITEMS.twoChickenjoy, quantity: 1 }).spicyPieces).toBe(0)
    expectCode(() => resolveLine(catalog, { itemId: ITEMS.twoChickenjoy, quantity: 1, spicyPieces: 3 }), 'INVALID_SPICY_SPLIT')
    expectCode(() => resolveLine(catalog, { itemId: ITEMS.yumburger, quantity: 1, spicyPieces: 1 }), 'INVALID_SPICY_SPLIT')
  })

  it('rejects quantities outside 1..20', () => {
    expectCode(() => resolveLine(catalog, { itemId: ITEMS.yumburger, quantity: 0 }), 'INVALID_INPUT')
    expectCode(() => resolveLine(catalog, { itemId: ITEMS.yumburger, quantity: 21 }), 'INVALID_INPUT')
  })
})

describe('cart operations', () => {
  it('merges identical choices into one line and keeps different choices separate', () => {
    const ids = sequentialIds()
    let { lines } = add([], { itemId: ITEMS.oneChickenjoy, quantity: 1 }, ids)
    ;({ lines } = add(lines, { itemId: ITEMS.oneChickenjoy, quantity: 2 }, ids))
    expect(lines).toHaveLength(1)
    expect(lines[0]?.quantity).toBe(3)
    ;({ lines } = add(lines, { itemId: ITEMS.oneChickenjoy, quantity: 1, selections: { 'chicken-type': ['spicy-chickenjoy'] } }, ids))
    expect(lines).toHaveLength(2)
  })

  it('caps merged quantity', () => {
    const { lines } = add([], { itemId: ITEMS.yumburger, quantity: 15 })
    expectCode(() => add(lines, { itemId: ITEMS.yumburger, quantity: 10 }), 'INVALID_QUANTITY')
  })

  it('caps the number of distinct lines', () => {
    const ids = sequentialIds()
    const lines: StoredLine[] = Array.from({ length: MAX_CART_LINES }, (_, n) => ({
      lineId: `x${n}`,
      itemId: ITEMS.twoChickenjoy,
      quantity: 1,
      selections: {},
      spicyPieces: n % 3,
    }))
    expectCode(() => addLine(lines, catalog, { itemId: ITEMS.yumburger, quantity: 1 }, ids), 'CART_FULL')
  })

  it('updates quantity, and quantity 0 removes the line', () => {
    const { lines, lineId } = add([], { itemId: ITEMS.yumburger, quantity: 1 })
    expect(updateLine(lines, catalog, lineId, { quantity: 4 })[0]?.quantity).toBe(4)
    expect(updateLine(lines, catalog, lineId, { quantity: 0 })).toEqual([])
    expectCode(() => updateLine(lines, catalog, lineId, { quantity: 99 }), 'INVALID_QUANTITY')
  })

  it('re-validates when options change, and merges with an identical line', () => {
    const ids = sequentialIds()
    let { lines } = add([], { itemId: ITEMS.oneChickenjoy, quantity: 1 }, ids)
    const spicy = add(lines, { itemId: ITEMS.oneChickenjoy, quantity: 2, selections: { 'chicken-type': ['spicy-chickenjoy'] } }, ids)
    lines = updateLine(spicy.lines, catalog, spicy.lineId, { selections: { 'chicken-type': ['regular-chickenjoy'] } })
    expect(lines).toHaveLength(1)
    expect(lines[0]?.quantity).toBe(3)
    expectCode(() => updateLine(lines, catalog, lines[0]!.lineId, { selections: { 'add-drink': ['nope'] } }), 'OPTION_NOT_FOUND')
  })

  it('removes exactly one line by id (not every line with a similar name)', () => {
    const ids = sequentialIds()
    let { lines } = add([], { itemId: ITEMS.oneChickenjoy, quantity: 1 }, ids)
    ;({ lines } = add(lines, { itemId: ITEMS.twoChickenjoy, quantity: 1 }, ids))
    expect(removeLine(lines, 'line-1').map((l) => l.itemId)).toEqual([ITEMS.twoChickenjoy])
    expectCode(() => removeLine(lines, 'missing'), 'LINE_NOT_FOUND')
  })
})

describe('pricing', () => {
  it('prices from the catalog, including option deltas', () => {
    const { lines } = add([], {
      itemId: ITEMS.yumburger,
      quantity: 2,
      selections: { 'add-drink': ['pineapple-juice'], 'add-fries': ['regular-fries'] },
    })
    const cart = priceCart(catalog, { sessionId: 's', lines, version: 1, updatedAt: 'now' })
    // Yumburger ₱46 + Pineapple Juice ₱25 + Regular Fries ₱40 = ₱111, × 2
    expect(cart.lines[0]?.unitPrice).toBe(11100)
    expect(cart.total).toBe(22200)
    expect(cart.itemCount).toBe(2)
    expect(cart.lines[0]?.selections.map((s) => s.optionName)).toEqual(['Pineapple Juice', 'Regular Fries'])
  })

  it('charges ₱0 for a drink included in a meal', () => {
    const { lines } = add([], { itemId: ITEMS.kiddieMeal, quantity: 1, selections: { 'choose-drink': ['coke-regular'] } })
    const cart = priceCart(catalog, { sessionId: 's', lines, version: 1, updatedAt: 'now' })
    expect(cart.total).toBe(catalog.item(ITEMS.kiddieMeal)!.price)
  })

  it('drops lines whose item left the menu', () => {
    const { lines } = add([], { itemId: ITEMS.yumburger, quantity: 1 })
    const cart = priceCart(catalogWithUnavailable(ITEMS.yumburger), { sessionId: 's', lines, version: 1, updatedAt: 'now' })
    expect(cart.lines).toEqual([])
    expect(cart.total).toBe(0)
  })
})
