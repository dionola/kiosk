'use client'

import type { Cart as CartModel, CartLine } from '@kiosk/core'
import { formatPeso } from '@kiosk/core'
import LoadingImage from '@/components/ui/LoadingImage'

interface CartProps {
  cart: CartModel
  busy: boolean
  onUpdateQuantity: (line: CartLine, quantity: number) => void
  onRemove: (line: CartLine) => void
  onClear: () => void
  onEdit: (line: CartLine) => void
  onCheckout: () => void
}

export function lineDetails(line: CartLine): string[] {
  const details = line.selections.map((s) => s.optionName)
  if (line.spicyPieces !== undefined) details.push(line.spicyPieces === 0 ? 'All regular' : `${line.spicyPieces} spicy`)
  return details
}

export default function Cart({ cart, busy, onUpdateQuantity, onRemove, onClear, onEdit, onCheckout }: CartProps) {
  if (cart.lines.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-12">
        <div className="w-32 h-32 bg-gray-50 rounded-full flex items-center justify-center text-6xl mb-6 grayscale opacity-50">🛒</div>
        <h3 className="text-3xl font-black text-gray-900 mb-2">Your cart is empty</h3>
        <p className="text-xl text-gray-500 max-w-sm">Add some Jollibee favorites to get started!</p>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col h-full lg:flex-row gap-8 lg:gap-12">
      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex justify-between items-end mb-6">
          <div className="flex items-center gap-3">
            <h3 className="text-3xl font-black text-red-700 italic uppercase">Your Order</h3>
            <span className="px-3 py-1 bg-jollibee-yellow text-red-700 rounded-full text-sm font-black shadow-sm">{cart.itemCount} Items</span>
          </div>
          <button onClick={onClear} disabled={busy} className="text-xs font-black text-gray-400 hover:text-red-500 uppercase tracking-[0.2em] transition-colors">
            Clear All
          </button>
        </div>

        <ul className="flex-1 overflow-y-auto custom-scrollbar pr-4 space-y-4">
          {cart.lines.map((line) => (
            <li
              key={line.lineId}
              data-testid="cart-line"
              onClick={() => onEdit(line)}
              className="group flex gap-4 p-4 bg-white border border-gray-100 rounded-[2rem] shadow-sm hover:shadow-xl hover:shadow-red-500/10 transition-all border-l-[12px] border-l-jollibee-red cursor-pointer"
            >
              <div className="relative w-24 h-24 sm:w-32 sm:h-32 rounded-2xl overflow-hidden flex-shrink-0 bg-gray-50 border border-gray-100">
                <LoadingImage src={line.image} alt={line.name} className="w-full h-full object-cover scale-110" fallback={<span className="text-3xl">🍗</span>} />
              </div>
              <div className="flex-1 flex flex-col py-1">
                <div className="flex justify-between items-start">
                  <h4 className="text-lg sm:text-xl font-black text-gray-900 leading-tight uppercase italic">{line.name}</h4>
                  <button
                    aria-label={`Remove ${line.name}`}
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation()
                      onRemove(line)
                    }}
                    className="w-8 h-8 flex items-center justify-center text-xl text-gray-300 hover:text-jollibee-red hover:bg-red-50 rounded-full transition-all"
                  >
                    ×
                  </button>
                </div>
                {lineDetails(line).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {lineDetails(line).map((detail) => (
                      <span key={detail} className="inline-flex items-center px-3 py-0.5 bg-red-50 text-red-600 text-[10px] font-black rounded-lg border border-red-100 uppercase italic">
                        {detail}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-end justify-between mt-auto">
                  <div className="flex items-center gap-2 bg-gray-50 p-1.5 rounded-2xl">
                    <button
                      aria-label="Decrease quantity"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation()
                        onUpdateQuantity(line, line.quantity - 1)
                      }}
                      className="w-8 h-8 rounded-xl bg-white text-gray-600 hover:text-jollibee-red shadow-sm active:scale-90 transition-all text-lg font-bold"
                    >
                      −
                    </button>
                    <span data-testid="line-quantity" className="w-8 text-center text-lg font-black text-gray-900">
                      {line.quantity}
                    </span>
                    <button
                      aria-label="Increase quantity"
                      disabled={busy}
                      onClick={(e) => {
                        e.stopPropagation()
                        onUpdateQuantity(line, line.quantity + 1)
                      }}
                      className="w-8 h-8 rounded-xl bg-jollibee-red text-white shadow-md active:scale-90 transition-all text-lg font-bold"
                    >
                      +
                    </button>
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-jollibee-red italic">{formatPeso(line.lineTotal)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="w-full lg:w-[360px] flex flex-col">
        <div className="bg-gradient-to-br from-red-600 to-jollibee-red rounded-[3rem] p-8 shadow-2xl shadow-red-200 text-white relative overflow-hidden">
          <h3 className="text-2xl font-black mb-8 italic uppercase tracking-tighter">Summary</h3>
          <div className="space-y-4 mb-10">
            <div className="flex justify-between text-lg font-bold text-white/80">
              <span>Items</span>
              <span>{cart.itemCount}</span>
            </div>
            <div className="h-px bg-white/20 my-6" />
            <div className="flex justify-between items-baseline">
              <span className="text-xl font-black uppercase italic">To Pay</span>
              <div className="text-right">
                <span data-testid="cart-total" className="text-5xl font-black text-jollibee-yellow tracking-tighter block drop-shadow-md">
                  {formatPeso(cart.total)}
                </span>
                <span className="text-[10px] font-black text-white/60 uppercase">VAT included</span>
              </div>
            </div>
          </div>
          <button
            onClick={onCheckout}
            disabled={busy}
            className="w-full py-6 bg-jollibee-yellow text-red-700 rounded-3xl font-black text-2xl shadow-xl hover:bg-white hover:scale-[1.03] active:scale-[0.98] transition-all uppercase italic tracking-tighter"
          >
            Proceed to Pay →
          </button>
        </div>
      </div>
    </div>
  )
}
