'use client'

import type { CartLine, Catalog, LineRequest, MenuItem, OptionGroup } from '@kiosk/core'
import { formatPeso, priceLine } from '@kiosk/core'
import { useMemo, useState } from 'react'
import LoadingImage from '@/components/ui/LoadingImage'

export type CustomizerResult =
  | { mode: 'add'; line: LineRequest }
  | { mode: 'edit'; lineId: string; patch: { quantity: number; selections: Record<string, string[]>; spicyPieces?: number } }

interface ItemCustomizerProps {
  catalog: Catalog
  item: MenuItem
  /** When editing an existing cart line. */
  line?: CartLine
  busy?: boolean
  onSubmit: (result: CustomizerResult) => void
  onClose: () => void
}

const GROUP_ICON: Record<OptionGroup['kind'], string> = { drink: '🥤', 'drink-size': '📏', fries: '🍟', chicken: '🍗' }

function initialSelections(groups: OptionGroup[], line?: CartLine): Record<string, string[]> {
  if (line) {
    const fromLine: Record<string, string[]> = {}
    for (const s of line.selections) (fromLine[s.groupId] ??= []).push(s.optionId)
    return fromLine
  }
  return Object.fromEntries(groups.filter((g) => g.defaultOptionId).map((g) => [g.id, [g.defaultOptionId!]]))
}

export default function ItemCustomizer({ catalog, item, line, busy, onSubmit, onClose }: ItemCustomizerProps) {
  const groups = useMemo(() => catalog.groupsFor(item), [catalog, item])
  const [quantity, setQuantity] = useState(line?.quantity ?? 1)
  const [selections, setSelections] = useState(() => initialSelections(groups, line))
  const [spicyPieces, setSpicyPieces] = useState(line?.spicyPieces ?? 0)

  const missing = groups.filter((g) => (selections[g.id]?.length ?? 0) < g.minSelect)
  const preview = priceLine(catalog, {
    lineId: 'preview',
    itemId: item.id,
    quantity,
    selections,
    ...(item.spicySplit ? { spicyPieces } : {}),
  })

  const toggle = (group: OptionGroup, optionId: string) => {
    setSelections((prev) => {
      const current = prev[group.id] ?? []
      let next: string[]
      if (current.includes(optionId)) {
        next = group.required && current.length <= group.minSelect ? current : current.filter((id) => id !== optionId)
      } else if (group.maxSelect === 1) {
        next = [optionId]
      } else {
        next = current.length < group.maxSelect ? [...current, optionId] : current
      }
      return { ...prev, [group.id]: next }
    })
  }

  const submit = () => {
    const chosen = Object.fromEntries(Object.entries(selections).filter(([, ids]) => ids.length > 0))
    const split = item.spicySplit ? { spicyPieces } : {}
    onSubmit(
      line
        ? { mode: 'edit', lineId: line.lineId, patch: { quantity, selections: chosen, ...split } }
        : { mode: 'add', line: { itemId: item.id, quantity, selections: chosen, ...split } },
    )
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-hidden shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gradient-to-r from-red-50 to-white">
          <div>
            <h2 className="text-2xl md:text-3xl font-black text-gray-900 leading-tight">{item.name}</h2>
            <p className="text-jollibee-red font-bold text-lg">{formatPeso(item.price)}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 flex items-center justify-center rounded-full bg-gray-100 text-gray-500 hover:bg-jollibee-red hover:text-white transition-all shadow-sm"
          >
            <span className="text-2xl leading-none">×</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar p-6">
          <div className="flex flex-col md:flex-row gap-6 mb-8">
            {item.image && (
              <div className="relative w-full md:w-1/2 aspect-square rounded-2xl overflow-hidden shadow-md">
                <LoadingImage src={item.image} alt={item.name} className="w-full h-full object-cover" fallback={<span className="text-5xl">🍗</span>} />
              </div>
            )}
            <div className="flex-1">
              <p className="text-gray-600 leading-relaxed mb-6">{item.description ?? 'A Jollibee favorite, served with a smile.'}</p>
              <div className="bg-gray-50 p-4 rounded-2xl flex items-center justify-between">
                <span className="font-bold text-gray-700">Quantity</span>
                <div className="flex items-center gap-4">
                  <button
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    className="w-10 h-10 rounded-xl bg-white shadow-sm border border-gray-200 text-xl font-bold hover:bg-gray-100 active:scale-95 transition-all"
                  >
                    −
                  </button>
                  <span className="text-2xl font-black w-8 text-center text-gray-900">{quantity}</span>
                  <button
                    aria-label="Increase quantity"
                    onClick={() => setQuantity(Math.min(20, quantity + 1))}
                    className="w-10 h-10 rounded-xl bg-jollibee-red shadow-md text-white text-xl font-bold hover:bg-red-600 active:scale-95 transition-all"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

          {item.spicySplit && (
            <div className="mb-8 p-6 bg-red-50 rounded-2xl border-2 border-red-100">
              <h3 className="text-xl font-black text-gray-800 mb-2 uppercase tracking-tight">🌶️ Spiciness</h3>
              <p className="text-sm text-gray-600 mb-4 font-medium">How many of the {item.spicySplit.pieces} pieces should be spicy?</p>
              <div className="flex items-center gap-4 bg-white p-3 rounded-xl shadow-sm border border-red-100">
                <div className="flex-1 text-center font-bold text-gray-700">
                  <span className="text-2xl text-jollibee-red mr-1">{item.spicySplit.pieces - spicyPieces}</span>
                  <span className="text-sm uppercase tracking-wider">Regular</span>
                </div>
                <input
                  type="range"
                  aria-label="Spicy pieces"
                  min={0}
                  max={item.spicySplit.pieces}
                  value={spicyPieces}
                  onChange={(e) => setSpicyPieces(Number.parseInt(e.target.value, 10))}
                  className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-red-600"
                />
                <div className="flex-1 text-center font-bold text-gray-700">
                  <span className="text-2xl text-red-600 mr-1">{spicyPieces}</span>
                  <span className="text-sm uppercase tracking-wider">Spicy</span>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-8">
            {groups.map((group) => {
              const isMissing = missing.includes(group)
              return (
                <fieldset key={group.id} className="space-y-4">
                  <legend className="flex items-center gap-2">
                    <span className="text-xl">{GROUP_ICON[group.kind]}</span>
                    <span className="text-lg font-black text-gray-800 uppercase tracking-wider">{group.name}</span>
                    <span
                      className={`ml-2 text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${
                        group.required ? (isMissing ? 'bg-jollibee-red text-white' : 'bg-red-50 text-red-600') : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {group.required ? 'Required' : 'Optional'}
                    </span>
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {group.options.map((option) => {
                      const selected = selections[group.id]?.includes(option.id) ?? false
                      return (
                        <button
                          key={option.id}
                          role={group.maxSelect === 1 ? 'radio' : 'checkbox'}
                          aria-checked={selected}
                          onClick={() => toggle(group, option.id)}
                          className={`flex items-center justify-between p-4 rounded-2xl border-2 transition-all text-left ${
                            selected ? 'border-jollibee-red bg-red-50 ring-1 ring-jollibee-red shadow-md' : 'border-gray-100 hover:border-red-200 bg-white shadow-sm'
                          }`}
                        >
                          <span className="flex flex-col">
                            <span className={`font-bold ${selected ? 'text-jollibee-red' : 'text-gray-800'}`}>{option.name}</span>
                            <span className={`text-sm font-semibold ${option.priceDelta ? 'text-gray-500' : 'text-green-600'}`}>
                              {option.priceDelta ? `+${formatPeso(option.priceDelta)}` : 'Included'}
                            </span>
                          </span>
                          {selected && <span className="w-6 h-6 rounded-full bg-jollibee-red flex items-center justify-center text-white text-xs">✓</span>}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )
            })}
          </div>
        </div>

        <div className="p-6 border-t border-gray-100 bg-gray-50/50 flex items-center justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-sm font-bold text-gray-500 uppercase">Total</span>
            <span className="text-3xl font-black text-jollibee-red leading-none">{preview ? formatPeso(preview.lineTotal) : '—'}</span>
            {missing.length > 0 && <span className="text-xs font-bold text-red-600 mt-1">Still needed: {missing.map((g) => g.name).join(', ')}</span>}
          </div>
          <button
            onClick={submit}
            disabled={missing.length > 0 || busy}
            className="px-10 py-4 bg-jollibee-red text-white rounded-2xl hover:bg-red-600 active:scale-[0.98] transition-all font-black text-xl shadow-lg shadow-red-200 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {line ? 'Update Cart' : 'Add to Cart'}
          </button>
        </div>
      </div>
    </div>
  )
}
