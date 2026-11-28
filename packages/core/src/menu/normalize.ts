/**
 * One-way conversion from the scraped source menu (data/menu.source.json) into
 * the kiosk's own menu model (data/menu.json).
 *
 * The source data is messy: duplicate ids and names, combos encoded in item
 * names, and option "templates" whose choices are re-used with different
 * prices ("Coke - Regular" is free inside a meal but +₱20 as an add-on).
 * All of the clean-up heuristics live here, run once at build time, and the
 * committed output is what the app reads. Runtime code never sees the source.
 */
import { z } from 'zod'
import { pesosToCentavos } from '../shared/money'
import { slugify } from '../shared/ids'
import type { Category, Menu, MenuItem, OptionGroup } from './schema'
import { MenuSchema } from './schema'

export const SourceMenuSchema = z.object({
  restaurant: z.string(),
  menu_version: z.string(),
  last_updated: z.string(),
  categories: z.array(
    z.object({
      category_id: z.string(),
      category_name: z.string(),
      items: z.array(
        z.object({
          item_id: z.string(),
          name: z.string(),
          description: z.string().optional(),
          base_price: z.number(),
          image: z.string().optional(),
          options: z.array(z.string()).optional(),
        }),
      ),
    }),
  ),
  option_templates: z.record(
    z.string(),
    z.object({
      option_type: z.string(),
      option_name: z.string(),
      required: z.boolean(),
      choices: z.array(z.object({ name: z.string(), price_modifier: z.number() })),
    }),
  ),
})
export type SourceMenu = z.infer<typeof SourceMenuSchema>

export interface NormalizeReport {
  skippedCombos: string[]
  skippedDuplicates: string[]
}

const NO_CHOICE = /^no (drink|fries)$/i
const INCLUDED = /\s*\(Included\)/gi

function cleanChoiceName(name: string) {
  return name.replace(INCLUDED, '').trim()
}

function buildOptionGroups(source: SourceMenu): { groups: Record<string, OptionGroup>; templateToGroups: Record<string, string[]> } {
  const t = source.option_templates
  const choices = (templateId: string) => {
    const template = t[templateId]
    if (!template) throw new Error(`source menu is missing option template "${templateId}"`)
    return template.choices
      .filter((c) => !NO_CHOICE.test(c.name))
      .map((c) => ({ id: slugify(cleanChoiceName(c.name)), name: cleanChoiceName(c.name), priceDelta: pesosToCentavos(c.price_modifier) }))
  }

  const includedDrinks = choices('drink_included')
  const groups: OptionGroup[] = [
    { id: 'add-drink', name: 'Add a Drink', kind: 'drink', required: false, minSelect: 0, maxSelect: 1, options: choices('drink') },
    {
      id: 'choose-drink',
      name: 'Choose Your Drink',
      kind: 'drink',
      required: true,
      minSelect: 1,
      maxSelect: 1,
      // "Upsize" is a size modifier, not a drink: it becomes its own group below.
      options: includedDrinks.filter((o) => !o.id.startsWith('upsize')),
    },
    {
      id: 'upsize-drink',
      name: 'Drink Size',
      kind: 'drink-size',
      required: false,
      minSelect: 0,
      maxSelect: 1,
      options: includedDrinks.filter((o) => o.id.startsWith('upsize')),
    },
    { id: 'add-fries', name: 'Add Fries', kind: 'fries', required: false, minSelect: 0, maxSelect: 1, options: choices('fries') },
    {
      id: 'fries-size',
      name: 'Fries Size',
      kind: 'fries',
      required: true,
      minSelect: 1,
      maxSelect: 1,
      defaultOptionId: 'regular-fries',
      options: choices('fries_included'),
    },
    {
      id: 'chicken-type',
      name: 'Chicken Type',
      kind: 'chicken',
      required: true,
      minSelect: 1,
      maxSelect: 1,
      defaultOptionId: 'regular-chickenjoy',
      options: choices('chicken_type'),
    },
  ]

  return {
    groups: Object.fromEntries(groups.map((g) => [g.id, g])),
    templateToGroups: {
      drink: ['add-drink'],
      drink_included: ['choose-drink', 'upsize-drink'],
      fries: ['add-fries'],
      fries_included: ['fries-size'],
      chicken_type: ['chicken-type'],
    },
  }
}

function normalizeName(name: string) {
  return name.toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ')
}

const KEEP_KEYWORDS = ['super meal', 'bucket', 'family meal', 'kiddie meal', 'bundle', 'pan', 'platter', 'sharing', 'perfect pair']
const COMBO_KEYWORDS = [
  'with drink', 'with fries', 'with coke', 'with iced tea', 'with sprite', 'with minute maid', 'with pineapple juice',
  'with float', 'with coffee', 'w/ drink', 'w/ fries', 'w/ coke', 'w/ iced tea', 'w/ sprite', 'w/ minute maid',
  'w/ pineapple juice', 'w/ float', 'w/ coffee', '& reg. fries', '& fries', '& drink', 'plus drink', 'with side', 'w/ side',
]

/** Combos are dropped because the same thing is expressed as base item + options. */
function isRedundantCombo(name: string) {
  const n = normalizeName(name)
  if (KEEP_KEYWORDS.some((k) => n.includes(k))) return false
  return COMBO_KEYWORDS.some((k) => n.includes(k))
}

function dedupeKey(name: string) {
  return name.toLowerCase().replace(/[–—]/g, '-').replace(/[^a-z0-9]/g, '')
}

const FAMILY_KEYWORDS = ['bucket', 'family', 'pan', 'box', 'sharing', 'savers', 'platter', 'bundle', 'party']

function itemGroups(name: string, templates: string[]): { name: string; templates: string[] } {
  const n = name.toLowerCase()
  const isFamily = FAMILY_KEYWORDS.some((k) => n.includes(k))
  const isLargeBurgerSteak = n.includes('burger steak') && /\b(6|8)\s*-?\s*pc/.test(n)
  const isSuperMeal = n.includes('super meal')
  const isKiddieMeal = n.includes('kiddie meal') && (n.includes('chickenjoy') || n.includes('nugget'))

  if (isFamily || isLargeBurgerSteak) {
    // Sharing meals are sold without individual drink options.
    return {
      templates: templates.filter((t) => t !== 'drink' && t !== 'drink_included'),
      name: name
        .replace(/\s*[&,]\s*drinks?/gi, '')
        .replace(/\s*with\s*drinks?/gi, '')
        .replace(/\s*w\/\s*drinks?/gi, '')
        .trim(),
    }
  }
  if (isSuperMeal || isKiddieMeal) {
    // Meals include a drink the customer must choose.
    return { name, templates: [...templates.filter((t) => t !== 'drink' && t !== 'drink_included'), 'drink_included'] }
  }
  return { name, templates }
}

function spicySplit(name: string): MenuItem['spicySplit'] {
  const n = name.toLowerCase()
  const pieces = n.match(/(\d+)\s*-?\s*pc\./i)
  if (!n.includes('chickenjoy') || !pieces?.[1]) return undefined
  const count = Number.parseInt(pieces[1], 10)
  return count > 1 ? { pieces: count } : undefined
}

function tidyName(name: string) {
  return name
    .replace(/\bWtih\b/g, 'With')
    .replace(/\s*[–—]\s*/g, ' - ')
    .replace(/(\d)\s*-?\s*pc\.?(?=\s)/gi, '$1-pc.')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeMenu(input: unknown): { menu: Menu; report: NormalizeReport } {
  const source = SourceMenuSchema.parse(input)
  const { groups, templateToGroups } = buildOptionGroups(source)
  const report: NormalizeReport = { skippedCombos: [], skippedDuplicates: [] }
  const seen = new Set<string>()
  const usedIds = new Set<string>()
  const categories: Category[] = []
  const items: MenuItem[] = []

  source.categories.forEach((sourceCategory, categoryIndex) => {
    const categoryId = slugify(sourceCategory.category_id)
    const categoryItems: MenuItem[] = []

    sourceCategory.items.forEach((sourceItem, itemIndex) => {
      if (isRedundantCombo(sourceItem.name)) {
        report.skippedCombos.push(sourceItem.name)
        return
      }
      const key = dedupeKey(tidyName(sourceItem.name))
      if (seen.has(key)) {
        report.skippedDuplicates.push(sourceItem.name)
        return
      }
      seen.add(key)

      const shaped = itemGroups(sourceItem.name, sourceItem.options ?? [])
      const name = tidyName(shaped.name)
      const split = spicySplit(name)
      const optionGroupIds = [...new Set(shaped.templates.flatMap((t) => templateToGroups[t] ?? []))].filter(
        // A multi-piece order uses the spicy split instead of a single chicken type.
        (g) => !(split && g === 'chicken-type'),
      )

      let id = slugify(name)
      for (let n = 2; usedIds.has(id); n++) id = `${slugify(name)}-${n}`
      usedIds.add(id)

      categoryItems.push({
        id,
        categoryId,
        name,
        description: sourceItem.description?.trim() || null,
        price: pesosToCentavos(sourceItem.base_price),
        image: sourceItem.image ?? null,
        available: true,
        sequence: itemIndex * 10,
        optionGroupIds,
        ...(split ? { spicySplit: split } : {}),
      })
    })

    if (categoryItems.length === 0) return
    categories.push({
      id: categoryId,
      name: sourceCategory.category_name,
      image: categoryItems[0]?.image ?? null,
      sequence: categoryIndex * 10,
    })
    items.push(...categoryItems)
  })

  // Only ship option groups that at least one item uses.
  const usedGroups = new Set(items.flatMap((i) => i.optionGroupIds))
  const menu = MenuSchema.parse({
    version: `${source.menu_version}+${source.last_updated}`,
    currency: 'PHP',
    categories,
    optionGroups: Object.fromEntries(Object.entries(groups).filter(([id]) => usedGroups.has(id))),
    items,
  })
  return { menu, report }
}
