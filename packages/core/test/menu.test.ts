import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { normalizeMenu } from '../src/menu/normalize'
import { MenuSchema } from '../src/menu/schema'
import { catalog, ITEMS } from './fixtures'

const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data')
const read = (file: string) => JSON.parse(readFileSync(path.join(dataDir, file), 'utf8'))

describe('menu data', () => {
  it('committed menu.json is valid and matches what the normalizer produces from the source', () => {
    const committed = read('menu.json')
    expect(() => MenuSchema.parse(committed)).not.toThrow()
    expect(normalizeMenu(read('menu.source.json')).menu).toEqual(committed)
  })

  it('stores every price as integer centavos', () => {
    for (const item of catalog.menu.items) expect(Number.isInteger(item.price)).toBe(true)
    for (const group of Object.values(catalog.menu.optionGroups)) {
      for (const option of group.options) expect(Number.isInteger(option.priceDelta)).toBe(true)
    }
  })

  it('keeps per-group prices for the same drink (free in a meal, +₱20 as an add-on)', () => {
    expect(catalog.option('choose-drink', 'coke-regular')?.priceDelta).toBe(0)
    expect(catalog.option('add-drink', 'coke-regular')?.priceDelta).toBe(2000)
  })

  it('models meal drinks as required with no default, and chicken type as required with a default', () => {
    expect(catalog.group('choose-drink')).toMatchObject({ required: true, minSelect: 1 })
    expect(catalog.group('choose-drink')?.defaultOptionId).toBeUndefined()
    expect(catalog.group('chicken-type')).toMatchObject({ required: true, defaultOptionId: 'regular-chickenjoy' })
  })

  it('splits the "Upsize" choice out of the drink flavour group', () => {
    expect(catalog.group('choose-drink')?.options.map((o) => o.id)).not.toContain('upsize-to-large-drink')
    expect(catalog.group('upsize-drink')?.options.map((o) => o.id)).toEqual(['upsize-to-large-drink'])
  })

  it('drops "No Drink"/"No Fries" pseudo-options (not choosing is how you say no)', () => {
    const all = Object.values(catalog.menu.optionGroups).flatMap((g) => g.options.map((o) => o.name.toLowerCase()))
    expect(all).not.toContain('no drink')
    expect(all).not.toContain('no fries')
  })

  it('gives multi-piece Chickenjoy a spicy split instead of a single chicken type', () => {
    const item = catalog.item(ITEMS.twoChickenjoy)!
    expect(item.spicySplit).toEqual({ pieces: 2 })
    expect(item.optionGroupIds).not.toContain('chicken-type')
  })

  it('has unique, slug-shaped ids and no duplicated item names', () => {
    const names = catalog.menu.items.map((i) => i.name.toLowerCase().replace(/[^a-z0-9]/g, ''))
    expect(new Set(names).size).toBe(names.length)
  })

  it('only ships option groups that are used', () => {
    const used = new Set(catalog.menu.items.flatMap((i) => i.optionGroupIds))
    expect(Object.keys(catalog.menu.optionGroups).sort()).toEqual([...used].sort())
  })
})
