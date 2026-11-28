import type { Menu, MenuItem, MenuOption, OptionGroup } from './schema'
import { MenuSchema } from './schema'

/**
 * Read-only, indexed view over a validated menu. All price and option lookups
 * go through here so that business rules never touch raw menu JSON.
 */
export class Catalog {
  private readonly itemsById: Map<string, MenuItem>

  constructor(readonly menu: Menu) {
    this.itemsById = new Map(menu.items.map((item) => [item.id, item]))
  }

  static fromJson(json: unknown): Catalog {
    return new Catalog(MenuSchema.parse(json))
  }

  get version() {
    return this.menu.version
  }

  item(id: string): MenuItem | undefined {
    return this.itemsById.get(id)
  }

  group(id: string): OptionGroup | undefined {
    return this.menu.optionGroups[id]
  }

  groupsFor(item: MenuItem): OptionGroup[] {
    return item.optionGroupIds.map((id) => this.menu.optionGroups[id]).filter((g): g is OptionGroup => Boolean(g))
  }

  option(groupId: string, optionId: string): MenuOption | undefined {
    return this.group(groupId)?.options.find((o) => o.id === optionId)
  }

  availableItems(): MenuItem[] {
    return this.menu.items.filter((item) => item.available)
  }
}
