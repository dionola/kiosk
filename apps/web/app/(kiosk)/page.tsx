'use client'

import type { CartLine, Menu, MenuItem, OrderType } from '@kiosk/core'
import { Catalog } from '@kiosk/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import AIChat from '@/components/kiosk/AIChat'
import type { CustomizerResult } from '@/components/kiosk/ItemCustomizer'
import ItemCustomizer from '@/components/kiosk/ItemCustomizer'
import type { CheckoutStage } from '@/components/kiosk/KioskOverlays'
import { AIDrawer, CartOverlay, KioskToast } from '@/components/kiosk/KioskOverlays'
import MenuDisplay from '@/components/kiosk/MenuDisplay'
import { api, ApiError } from '@/lib/client/api'
import { resetSessionId } from '@/lib/client/session'
import { useKioskCart } from '@/lib/client/useKioskCart'

export default function KioskPage() {
  const [menu, setMenu] = useState<Menu | null>(null)
  const [menuError, setMenuError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [showCart, setShowCart] = useState(false)
  const [showAI, setShowAI] = useState(false)
  const [stage, setStage] = useState<CheckoutStage>({ kind: 'cart' })
  const [customizing, setCustomizing] = useState<{ item: MenuItem; line?: CartLine } | null>(null)
  // Remounting the chat (new key) starts a fresh conversation for the next customer.
  const [chatKey, setChatKey] = useState(0)
  // One idempotency key per checkout attempt, so retries never double-order.
  const pendingOrderId = useRef<string | null>(null)

  const notify = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3000)
  }, [])

  const cart = useKioskCart(notify)
  const catalog = useMemo(() => (menu ? new Catalog(menu) : null), [menu])

  useEffect(() => {
    api
      .menu()
      .then(setMenu)
      .catch(() => setMenuError('Please ask a crew member for help.'))
  }, [])

  const submitCustomizer = async (result: CustomizerResult) => {
    const ok =
      result.mode === 'add' ? await cart.add(result.line) : await cart.update(result.lineId, result.patch)
    if (ok) {
      notify(result.mode === 'add' ? `Added ${customizing?.item.name}` : `Updated ${customizing?.item.name}`)
      setCustomizing(null)
    }
  }

  const editLine = (line: CartLine) => {
    const item = catalog?.item(line.itemId)
    if (item) setCustomizing({ item, line })
  }

  const updateQuantity = (line: CartLine, quantity: number) => {
    void (quantity <= 0 ? cart.remove(line.lineId) : cart.update(line.lineId, { quantity }))
  }

  const clearAll = async () => {
    await cart.clear()
    await api.resetChat().catch(() => undefined)
    setChatKey((k) => k + 1)
    notify('Cart cleared')
  }

  const chooseType = async (orderType: OrderType) => {
    pendingOrderId.current ??= crypto.randomUUID()
    setStage({ kind: 'placing' })
    try {
      const order = await api.placeOrder(pendingOrderId.current, orderType)
      setStage({ kind: 'done', order })
    } catch (error) {
      setStage({ kind: 'choose-type' })
      notify(error instanceof ApiError ? error.message : 'Could not place the order. Please try again.')
    }
  }

  const finish = () => {
    pendingOrderId.current = null
    resetSessionId()
    cart.reset()
    setChatKey((k) => k + 1)
    setStage({ kind: 'cart' })
    setShowCart(false)
  }

  return (
    <div className="relative min-h-screen bg-gradient-to-br from-jollibee-red to-red-700 overflow-hidden">
      <main className="max-w-7xl mx-auto p-4 lg:p-6 h-screen">
        <div className="h-full bg-white/5 rounded-3xl shadow-xl backdrop-blur-sm border border-white/10 overflow-hidden">
          <MenuDisplay menu={menu} error={menuError} onSelectItem={(item) => setCustomizing({ item })} />
        </div>
      </main>

      <div className="fixed bottom-8 right-8 flex flex-col items-end gap-4 z-40">
        <button
          onClick={() => setShowCart(true)}
          disabled={cart.cart.lines.length === 0}
          aria-label={`Open cart, ${cart.cart.itemCount} items`}
          className={`relative flex items-center justify-center w-20 h-20 rounded-full shadow-2xl transition-all ${
            cart.cart.lines.length > 0 ? 'bg-white text-jollibee-red hover:scale-110 active:scale-95' : 'bg-white/50 text-gray-400 cursor-not-allowed opacity-50'
          }`}
        >
          <span className="text-4xl">🛒</span>
          {cart.cart.itemCount > 0 && (
            <span
              data-testid="cart-count"
              className="absolute -top-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-jollibee-yellow text-red-700 text-sm font-black shadow-md border-4 border-white"
            >
              {cart.cart.itemCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setShowAI(true)}
          aria-label="Open AI assistant"
          className="flex items-center justify-center w-20 h-20 rounded-full bg-jollibee-yellow text-jollibee-red shadow-2xl hover:scale-110 hover:bg-yellow-400 active:scale-95 transition-all"
        >
          <span className="w-14 h-14 flex items-center justify-center bg-white rounded-full text-3xl shadow-inner">🤖</span>
        </button>
      </div>

      <CartOverlay
        open={showCart}
        cart={cart.cart}
        busy={cart.busy}
        stage={stage}
        onClose={() => {
          // Leaving checkout means the cart may change: the next attempt gets a new idempotency key.
          pendingOrderId.current = null
          setShowCart(false)
          setStage({ kind: 'cart' })
        }}
        onUpdateQuantity={updateQuantity}
        onRemove={(line) => void cart.remove(line.lineId)}
        onClear={() => void clearAll()}
        onEdit={editLine}
        onCheckout={() => setStage({ kind: 'choose-type' })}
        onChooseType={(type) => void chooseType(type)}
        onFinish={finish}
      />

      <AIDrawer open={showAI} onClose={() => setShowAI(false)}>
        <AIChat
          key={chatKey}
          onCartChange={cart.replace}
          onOpenCart={() => {
            setShowAI(false)
            setShowCart(true)
          }}
        />
      </AIDrawer>

      {customizing && catalog && (
        <ItemCustomizer
          key={customizing.line?.lineId ?? customizing.item.id}
          catalog={catalog}
          item={customizing.item}
          line={customizing.line}
          busy={cart.busy}
          onSubmit={(result) => void submitCustomizer(result)}
          onClose={() => setCustomizing(null)}
        />
      )}

      <KioskToast message={toast} />
    </div>
  )
}
