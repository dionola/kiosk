import type { Cart, LineRequest, Menu, Order, OrderType } from '@kiosk/core'
import { getSessionId } from './session'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'x-kiosk-session': getSessionId(), ...(init.body && !(init.body instanceof ArrayBuffer) ? { 'content-type': 'application/json' } : {}), ...init.headers },
  })
  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new ApiError(response.status, body?.error?.code ?? 'HTTP_ERROR', body?.error?.message ?? `Request failed (${response.status})`)
  }
  return body as T
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface ChatResponse {
  reply: string
  cart: Cart
  toolCalls: Array<{ name: string; ok: boolean }>
  degraded: boolean
}

export const api = {
  menu: () => request<Menu>('/api/menu'),
  cart: () => request<Cart>('/api/cart'),
  clearCart: () => request<Cart>('/api/cart', { method: 'DELETE' }),
  addLine: (line: LineRequest) => request<{ cart: Cart; lineId: string }>('/api/cart/lines', { method: 'POST', body: JSON.stringify(line) }),
  updateLine: (lineId: string, patch: { quantity?: number; selections?: Record<string, string[]>; spicyPieces?: number }) =>
    request<Cart>(`/api/cart/lines/${encodeURIComponent(lineId)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  removeLine: (lineId: string) => request<Cart>(`/api/cart/lines/${encodeURIComponent(lineId)}`, { method: 'DELETE' }),
  placeOrder: (orderId: string, orderType: OrderType) =>
    request<Order>('/api/orders', { method: 'POST', body: JSON.stringify({ orderId, orderType }) }),
  chatHistory: () => request<{ turns: ChatTurn[] }>('/api/ai/chat'),
  chat: (message: string) => request<ChatResponse>('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  resetChat: () => request<void>('/api/ai/chat', { method: 'DELETE' }),
  transcribe: (pcm: ArrayBuffer) =>
    request<{ text: string }>('/api/ai/transcribe', { method: 'POST', body: pcm, headers: { 'content-type': 'application/octet-stream' } }),
}
