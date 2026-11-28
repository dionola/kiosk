import { z } from 'zod'

const id = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'ids are lowercase slugs')
const centavos = z.number().int()

export const OptionSchema = z.object({
  id,
  name: z.string().min(1),
  /** Added to the item price when selected. Centavos, may be 0. */
  priceDelta: centavos.nonnegative(),
})

export const OptionGroupSchema = z
  .object({
    id,
    name: z.string().min(1),
    kind: z.enum(['drink', 'drink-size', 'fries', 'chicken']),
    /** When true the customer must pick at least `minSelect` options. */
    required: z.boolean(),
    minSelect: z.number().int().nonnegative(),
    maxSelect: z.number().int().positive(),
    /** Applied automatically when the customer does not choose (e.g. Regular Chickenjoy). */
    defaultOptionId: id.optional(),
    options: z.array(OptionSchema).min(1),
  })
  .superRefine((group, ctx) => {
    if (group.required && group.minSelect < 1) {
      ctx.addIssue({ code: 'custom', message: `required group ${group.id} needs minSelect >= 1` })
    }
    if (group.minSelect > group.maxSelect) {
      ctx.addIssue({ code: 'custom', message: `group ${group.id} minSelect > maxSelect` })
    }
    if (group.defaultOptionId && !group.options.some((o) => o.id === group.defaultOptionId)) {
      ctx.addIssue({ code: 'custom', message: `group ${group.id} default option does not exist` })
    }
  })

export const CategorySchema = z.object({
  id,
  name: z.string().min(1),
  image: z.string().url().nullable(),
  sequence: z.number().int(),
})

export const MenuItemSchema = z.object({
  id,
  categoryId: id,
  name: z.string().min(1),
  description: z.string().nullable(),
  price: centavos.positive(),
  image: z.string().url().nullable(),
  available: z.boolean(),
  sequence: z.number().int(),
  optionGroupIds: z.array(id),
  /** Multi-piece Chickenjoy: the customer may choose how many pieces are spicy. */
  spicySplit: z.object({ pieces: z.number().int().min(2) }).optional(),
})

export const MenuSchema = z
  .object({
    version: z.string(),
    currency: z.literal('PHP'),
    categories: z.array(CategorySchema).min(1),
    optionGroups: z.record(z.string(), OptionGroupSchema),
    items: z.array(MenuItemSchema).min(1),
  })
  .superRefine((menu, ctx) => {
    const categoryIds = new Set(menu.categories.map((c) => c.id))
    const itemIds = new Set<string>()
    for (const item of menu.items) {
      if (itemIds.has(item.id)) ctx.addIssue({ code: 'custom', message: `duplicate item id ${item.id}` })
      itemIds.add(item.id)
      if (!categoryIds.has(item.categoryId)) {
        ctx.addIssue({ code: 'custom', message: `item ${item.id} has unknown category ${item.categoryId}` })
      }
      for (const groupId of item.optionGroupIds) {
        if (!menu.optionGroups[groupId]) {
          ctx.addIssue({ code: 'custom', message: `item ${item.id} references unknown group ${groupId}` })
        }
      }
    }
    for (const [key, group] of Object.entries(menu.optionGroups)) {
      if (key !== group.id) ctx.addIssue({ code: 'custom', message: `group key ${key} != id ${group.id}` })
    }
  })

export type MenuOption = z.infer<typeof OptionSchema>
export type OptionGroup = z.infer<typeof OptionGroupSchema>
export type Category = z.infer<typeof CategorySchema>
export type MenuItem = z.infer<typeof MenuItemSchema>
export type Menu = z.infer<typeof MenuSchema>
