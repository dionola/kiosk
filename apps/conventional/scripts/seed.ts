import { readFileSync } from "node:fs";
import { join } from "node:path";

import { normalizeMenu, type RawMenu } from "../lib/domain/catalog";
import { db } from "../lib/db";
import {
  categories,
  itemOptionGroups,
  menuItems,
  menuMeta,
  optionGroups,
  options,
} from "../lib/db/schema";

async function main() {
  const raw = JSON.parse(
    readFileSync(join(process.cwd(), "data/menu.json"), "utf8"),
  ) as RawMenu;
  const menu = normalizeMenu(raw);
  await db.transaction(async (tx) => {
    await tx.delete(itemOptionGroups);
    await tx.delete(options);
    await tx.delete(optionGroups);
    await tx.delete(menuItems);
    await tx.delete(categories);
    await tx.delete(menuMeta);
    await tx.insert(menuMeta).values({ id: "demo", version: menu.version, currency: menu.currency });
    await tx.insert(categories).values(menu.categories);
    await tx.insert(menuItems).values(
      menu.items.map((item) => ({
        ...item,
        aliases: item.aliases ?? [],
      })),
    );
    await tx.insert(optionGroups).values(
      Object.values(menu.optionGroups).map((group) => ({
        id: group.id,
        name: group.name,
        kind: group.kind,
        required: group.required,
        minSelect: group.minSelect,
        maxSelect: group.maxSelect,
        defaultOptionId: group.defaultOptionId,
      })),
    );
    await tx.insert(options).values(
      Object.values(menu.optionGroups).flatMap((group) =>
        group.options.map((option) => ({
          id: option.id,
          groupId: group.id,
          name: option.name,
          priceDelta: option.priceDelta,
        })),
      ),
    );
    await tx.insert(itemOptionGroups).values(
      menu.items.flatMap((item) =>
        item.optionGroupIds.map((groupId, sequence) => ({
          itemId: item.id,
          groupId,
          sequence,
        })),
      ),
    );
  });
  console.log(`seeded ${menu.items.length} items`);
}

main().then(() => process.exit(0)).catch((error) => {
  console.error(error);
  process.exit(1);
});
