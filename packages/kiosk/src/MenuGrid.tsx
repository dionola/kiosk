"use client";

import type { Menu, MenuItem } from "@kiosk/contracts";
import { LoadingImage, cn, formatMoney } from "@kiosk/ui";

export function MenuGrid({
  menu,
  categoryId,
  onSelect,
}: {
  menu: Menu;
  categoryId: string;
  onSelect: (item: MenuItem) => void;
}) {
  const items = menu.items.filter(
    (item) => item.available && (categoryId === "all" || item.categoryId === categoryId),
  );
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item)}
          className={cn(
            "group flex flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white text-left shadow-sm transition",
            "hover:-translate-y-0.5 hover:border-brand-red hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-yellow/60",
          )}
        >
          <div className="relative aspect-[4/3] w-full bg-neutral-100">
            <LoadingImage src={item.image} alt={item.name} className="h-full w-full object-cover" />
          </div>
          <div className="flex flex-1 flex-col gap-1 p-3">
            <span className="line-clamp-2 text-sm font-bold leading-tight">{item.name}</span>
            <span className="mt-auto text-base font-black text-brand-red">
              {formatMoney(item.price)}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
