import type { Cart, Order } from '@kiosk/core'
import type { ModelClient } from '@kiosk/core/server'
import { createContainer, readConfig } from '@kiosk/core/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { DELETE as clearChat, GET as chatHistory, POST as chat } from '@/app/api/ai/chat/route'
import { POST as transcribe } from '@/app/api/ai/transcribe/route'
import { PATCH as patchLine, DELETE as deleteLine } from '@/app/api/cart/lines/[lineId]/route'
import { POST as addLine } from '@/app/api/cart/lines/route'
import { DELETE as clearCart, GET as getCart } from '@/app/api/cart/route'
import { GET as getMenu } from '@/app/api/menu/route'
import { POST as placeOrder } from '@/app/api/orders/route'
import { setContainer } from '@/lib/server/container'

const SESSION = 'e2b0c3d4-5f60-4a7b-8c9d-0e1f2a3b4c5d'

function req(method: string, body?: unknown, headers: Record<string, string> = {}) {
  return new Request('http://kiosk.test/api', {
    method,
    headers: { 'x-kiosk-session': SESSION, 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  })
}
const params = (lineId: string) => ({ params: Promise.resolve({ lineId }) })

const scriptedModel: ModelClient = {
  converse: async (request) => {
    const last = request.messages.at(-1)!
    if (last.content?.[0]?.toolResult) return { message: { role: 'assistant', content: [{ text: 'Added! Anything else?' }] }, stopReason: 'end_turn' }
    return {
      message: {
        role: 'assistant',
        content: [{ toolUse: { toolUseId: 't1', name: 'add_to_cart', input: { items: [{ itemId: 'yumburger', quantity: 2 }] } } }],
      },
      stopReason: 'tool_use',
    }
  },
}

beforeEach(() => {
  setContainer(createContainer(readConfig({ KIOSK_VOICE: 'disabled' }), { model: scriptedModel }))
})

describe('cart API', () => {
  it('requires a valid session header', async () => {
    const res = await getCart(new Request('http://kiosk.test/api/cart'))
    expect(res.status).toBe(400)
  })

  it('adds, updates, removes and clears lines, always returning the server-priced cart', async () => {
    // A client-supplied price is ignored; the server prices from the menu.
    const added = await addLine(req('POST', { itemId: 'yumburger', quantity: 1, price: 1, selections: { 'add-fries': ['regular-fries'] } }))
    expect(added.status).toBe(201)
    const { cart, lineId } = (await added.json()) as { cart: Cart; lineId: string }
    expect(cart.total).toBe(4600 + 4000)

    const patched = (await (await patchLine(req('PATCH', { quantity: 3 }), params(lineId))).json()) as Cart
    expect(patched.total).toBe(3 * 8600)

    const fetched = (await (await getCart(req('GET'))).json()) as Cart
    expect(fetched.lines).toHaveLength(1)

    expect((await deleteLine(req('DELETE'), params(lineId))).status).toBe(200)
    await addLine(req('POST', { itemId: 'yumburger', quantity: 1 }))
    expect(((await (await clearCart(req('DELETE'))).json()) as Cart).lines).toEqual([])
  })

  it('maps domain errors to HTTP status codes', async () => {
    expect((await addLine(req('POST', { itemId: 'nope', quantity: 1 }))).status).toBe(404)
    expect((await addLine(req('POST', { itemId: '1-pc-chickenjoy-kiddie-meal', quantity: 1 }))).status).toBe(400)
    expect((await patchLine(req('PATCH', { quantity: 2 }), params('missing'))).status).toBe(404)
    expect((await addLine(req('POST', 'not json'))).status).toBe(400)
  })
})

describe('orders API', () => {
  it('places an order from the server cart, idempotently', async () => {
    await addLine(req('POST', { itemId: 'yumburger', quantity: 2 }))
    const body = { orderId: '5d1f8a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b', orderType: 'take-out' }
    const first = await placeOrder(req('POST', body))
    expect(first.status).toBe(201)
    const order = (await first.json()) as Order
    expect(order).toMatchObject({ total: 9200, itemCount: 2, orderType: 'take-out' })
    const retry = (await (await placeOrder(req('POST', body))).json()) as Order
    expect(retry.orderNumber).toBe(order.orderNumber)
    expect(((await (await getCart(req('GET'))).json()) as Cart).lines).toEqual([])
  })

  it('rejects an empty cart with 409', async () => {
    const res = await placeOrder(req('POST', { orderId: '5d1f8a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2c', orderType: 'dine-in' }))
    expect(res.status).toBe(409)
  })
})

describe('AI API', () => {
  it('runs the agent, updates the cart and stores history server-side', async () => {
    const res = await chat(req('POST', { message: 'Dalawang Yumburger po' }))
    expect(res.status).toBe(200)
    const body = (await res.json()) as { reply: string; cart: Cart }
    expect(body.reply).toBe('Added! Anything else?')
    expect(body.cart.itemCount).toBe(2)
    const history = (await (await chatHistory(req('GET'))).json()) as { turns: unknown[] }
    expect(history.turns).toHaveLength(2)
    expect((await clearChat(req('DELETE'))).status).toBe(204)
  })

  it('rate limits per session', async () => {
    let last: Response | undefined
    for (let i = 0; i < 41; i++) last = await chat(req('POST', { message: 'hi' }))
    expect(last!.status).toBe(429)
    expect(last!.headers.get('retry-after')).toBe('3600')
  })

  it('returns 503 when AI or voice is disabled', async () => {
    setContainer(createContainer(readConfig({ KIOSK_AI: 'disabled', KIOSK_VOICE: 'disabled' })))
    expect((await chat(req('POST', { message: 'hi' }))).status).toBe(503)
    expect((await transcribe(req('POST', 'x'))).status).toBe(503)
  })

  it('rejects oversized audio before reading it', async () => {
    setContainer(createContainer(readConfig({ KIOSK_AI: 'disabled' }), { transcriber: { transcribe: async () => 'unused' } }))
    const res = await transcribe(req('POST', 'x', { 'content-length': String(10_000_000) }))
    expect(res.status).toBe(400)
  })
})

describe('menu API', () => {
  it('is cacheable at the CDN', async () => {
    const res = await getMenu()
    expect(res.headers.get('cache-control')).toContain('s-maxage=300')
    const menu = (await res.json()) as { items: unknown[] }
    expect(menu.items.length).toBeGreaterThan(50)
  })
})
