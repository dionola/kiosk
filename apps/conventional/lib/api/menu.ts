import type { Menu, MenuItem, OptionGroup } from "@kiosk/contracts";

import { db } from "../db";
import {
  categories,
  itemOptionGroups,
  menuItems,
  menuMeta,
  optionGroups,
  options,
} from "../db/schema";
import { NotFoundError } from "../domain/errors";

export async function loadMenu(): Promise<Menu> {
  const [meta] = await db.select().from(menuMeta).limit(1);
  if (!meta) throw new NotFoundError("Menu is not published");
  const [categoryRows, itemRows, groupRows, optionRows, linkRows] = await Promise.all([
    db.select().from(categories).orderBy(categories.sequence),
    db.select().from(menuItems).orderBy(menuItems.sequence),
    db.select().from(optionGroups),
    db.select().from(options),
    db.select().from(itemOptionGroups).orderBy(itemOptionGroups.sequence),
  ]);
  const groups: Record<string, OptionGroup> = {};
  for (const group of groupRows) {
    groups[group.id] = {
      id: group.id,
      name: group.name,
      kind: group.kind,
      required: group.required,
      minSelect: group.minSelect,
      maxSelect: group.maxSelect,
      defaultOptionId: group.defaultOptionId,
      options: optionRows
        .filter((option) => option.groupId === group.id)
        .map((option) => ({
          id: option.id,
          name: option.name,
          priceDelta: option.priceDelta,
        })),
    };
  }
  const items: MenuItem[] = itemRows.map((item) => ({
    id: item.id,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    price: item.price,
    image: item.image,
    available: item.available,
    sequence: item.sequence,
    optionGroupIds: linkRows
      .filter((link) => link.itemId === item.id)
      .map((link) => link.groupId),
    aliases: item.aliases ?? [],
    station: item.station,
    discountEligible: item.discountEligible,
  }));
  return {
    version: meta.version,
    currency: "PHP",
    categories: categoryRows,
    optionGroups: groups,
    items,
  };
}
