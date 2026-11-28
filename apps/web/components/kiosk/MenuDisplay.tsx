'use client'

import type { Menu, MenuItem } from '@kiosk/core'
import { formatPeso } from '@kiosk/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import LoadingImage from '@/components/ui/LoadingImage'

interface MenuDisplayProps {
  menu: Menu | null
  error: string | null
  onSelectItem: (item: MenuItem) => void
}

export default function MenuDisplay({ menu, error, onSelectItem }: MenuDisplayProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null)
  const itemsContainerRef = useRef<HTMLDivElement>(null)

  const categories = useMemo(() => menu?.categories ?? [], [menu])
  const activeCategoryId = selectedCategoryId ?? categories[0]?.id ?? null

  useEffect(() => {
    itemsContainerRef.current?.scrollTo(0, 0)
  }, [activeCategoryId])

  const items = useMemo(() => (menu?.items ?? []).filter((item) => item.categoryId === activeCategoryId), [menu, activeCategoryId])
  const categoryName = categories.find((c) => c.id === activeCategoryId)?.name ?? 'Menu'

  if (!menu) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-white via-red-50 to-yellow-50 px-6">
        <div className="w-full max-w-xl rounded-[2rem] border border-red-100 bg-white/90 p-8 shadow-xl text-center">
          <p className="text-sm font-black uppercase tracking-[0.24em] text-jollibee-red">{error ? 'Menu unavailable' : 'Preparing Menu'}</p>
          <h2 className="mt-2 text-3xl font-black text-red-800">{error ?? 'Loading Jollibee favorites...'}</h2>
          {!error && (
            <div className="mt-6 h-5 overflow-hidden rounded-full bg-red-100">
              <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-jollibee-red via-red-500 to-jollibee-yellow" />
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex bg-gradient-to-br from-white via-red-50 to-yellow-50">
      <aside className="w-32 sm:w-40 md:w-52 lg:w-56 xl:w-64 border-r border-red-100 bg-white/80">
        <nav aria-label="Menu categories" className="h-full overflow-y-auto no-scrollbar space-y-3 px-3 pb-4 pt-4">
          {categories.map((category) => {
            const isActive = activeCategoryId === category.id
            return (
              <button
                key={category.id}
                onClick={() => setSelectedCategoryId(category.id)}
                aria-pressed={isActive}
                aria-label={category.name}
                className={`w-full rounded-2xl overflow-hidden text-left shadow-sm transition-all ${
                  isActive ? 'ring-2 ring-jollibee-red ring-offset-2 ring-offset-white scale-[1.02]' : 'hover:shadow-md hover:-translate-y-0.5'
                }`}
              >
                <div className="relative aspect-square bg-gradient-to-br from-red-100 to-yellow-100">
                  <LoadingImage src={category.image} alt={category.name} className="w-full h-full object-cover" fallback={<span className="text-4xl">🍽️</span>} />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/20 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-2">
                    <p className="text-xs font-semibold text-white drop-shadow">{category.name}</p>
                  </div>
                </div>
              </button>
            )
          })}
        </nav>
      </aside>

      <section className="flex-1 h-full overflow-hidden flex flex-col">
        <header className="px-4 pt-4 pb-2">
          <h1 className="text-2xl md:text-3xl font-extrabold text-red-800 drop-shadow-sm">{categoryName}</h1>
        </header>
        <div ref={itemsContainerRef} className="flex-1 overflow-y-auto custom-scrollbar px-4 pb-4">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4">
            {items.map((item) => (
              <button
                key={item.id}
                data-testid={`menu-item-${item.id}`}
                onClick={() => onSelectItem(item)}
                className="bg-white/90 border border-red-100 rounded-2xl overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col group text-left"
              >
                <div className="relative w-full aspect-square overflow-hidden bg-gradient-to-br from-red-50 to-yellow-50">
                  <LoadingImage
                    src={item.image}
                    alt={item.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    fallback={<span className="text-4xl">🍗</span>}
                  />
                </div>
                <div className="p-2 md:p-3 flex-1 flex flex-col justify-between w-full">
                  <h3 className="text-[12px] md:text-sm font-bold text-gray-900 line-clamp-2 mb-1 leading-tight">{item.name}</h3>
                  <span className="text-sm md:text-base font-extrabold text-jollibee-red">{formatPeso(item.price)}</span>
                </div>
              </button>
            ))}
          </div>
          {items.length === 0 && <p className="py-12 text-center text-lg text-gray-500">No items found in this category.</p>}
        </div>
      </section>
    </div>
  )
}
