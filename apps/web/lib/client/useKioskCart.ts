'use client'

import type { Cart, LineRequest } from '@kiosk/core'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from './api'

const EMPTY: Cart = { sessionId: '', lines: [], itemCount: 0, total: 0, version: 0, menuVersion: '', updatedAt: '' }

/**
 * Client view of the server-owned cart. Every action calls the API and then
 * renders the cart the server returns; the browser never computes prices.
 */
export function useKioskCart(onError: (message: string) => void) {
  const [cart, setCart] = useState<Cart>(EMPTY)
  const [busy, setBusy] = useState(false)

  const run = useCallback(
    async <T,>(action: () => Promise<T>, pick: (result: T) => Cart): Promise<T | undefined> => {
      setBusy(true)
      try {
        const result = await action()
        setCart(pick(result))
        return result
      } catch (error) {
        onError(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
        return undefined
      } finally {
        setBusy(false)
      }
    },
    [onError],
  )

  const refresh = useCallback(() => run(api.cart, (c) => c), [run])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return {
    cart,
    busy,
    refresh,
    replace: setCart,
    add: (line: LineRequest) => run(() => api.addLine(line), (r) => r.cart),
    update: (lineId: string, patch: Parameters<typeof api.updateLine>[1]) => run(() => api.updateLine(lineId, patch), (c) => c),
    remove: (lineId: string) => run(() => api.removeLine(lineId), (c) => c),
    clear: () => run(api.clearCart, (c) => c),
    reset: () => setCart(EMPTY),
  }
}
