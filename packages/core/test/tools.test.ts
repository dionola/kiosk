import { describe, expect, it } from 'vitest'
import { toConverseToolSpecs, toGatewayToolSchemas } from '../src/ai/schemas'
import type { GatewaySchema } from '../src/ai/schemas'
import { kioskTools, runTool } from '../src/ai/tools'
import { ITEMS, SESSION, setup } from './fixtures'

function services() {
  const s = setup()
  return { ...s, services: { cart: s.cart, catalog: s.catalog }, ctx: { sessionId: SESSION } }
}

describe('kiosk tools', () => {
  it('add_to_cart adds several items and reports each one', async () => {
    const { services: svc, ctx, cart } = services()
    const outcome = await runTool(
      'add_to_cart',
      {
        items: [
          { itemId: ITEMS.oneChickenjoy, quantity: 2, selections: [{ groupId: 'chicken-type', optionIds: ['spicy-chickenjoy'] }] },
          { itemId: ITEMS.yumburger, quantity: 1, selections: [{ groupId: 'add-drink', optionIds: ['pineapple-juice'] }] },
        ],
      },
      ctx,
      svc,
    )
    expect(outcome.ok).toBe(true)
    expect((await cart.get(SESSION)).lines.map((l) => [l.itemId, l.quantity])).toEqual([
      [ITEMS.oneChickenjoy, 2],
      [ITEMS.yumburger, 1],
    ])
  })

  it('add_to_cart keeps the good items when one fails, and explains the failure', async () => {
    const { services: svc, ctx, cart } = services()
    const outcome = await runTool(
      'add_to_cart',
      { items: [{ itemId: ITEMS.yumburger, quantity: 1 }, { itemId: ITEMS.kiddieMeal, quantity: 1 }] },
      ctx,
      svc,
    )
    expect(outcome.ok).toBe(true)
    const output = outcome.output as { results: Array<{ ok: boolean; error?: { code: string } }> }
    expect(output.results.map((r) => r.ok)).toEqual([true, false])
    expect(output.results[1]?.error?.code).toBe('REQUIRED_OPTION_MISSING')
    expect((await cart.get(SESSION)).lines).toHaveLength(1)
  })

  it('update_cart_line, remove_from_cart and clear_cart act on line ids', async () => {
    const { services: svc, ctx, cart } = services()
    const { lineId } = await cart.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 1 })
    await cart.addLine(SESSION, { itemId: ITEMS.gravy, quantity: 1 })

    expect((await runTool('update_cart_line', { lineId, quantity: 3 }, ctx, svc)).ok).toBe(true)
    expect((await cart.get(SESSION)).lines[0]?.quantity).toBe(3)

    expect((await runTool('remove_from_cart', { lineIds: [lineId] }, ctx, svc)).ok).toBe(true)
    expect((await cart.get(SESSION)).lines.map((l) => l.itemId)).toEqual([ITEMS.gravy])

    expect((await runTool('clear_cart', {}, ctx, svc)).ok).toBe(true)
    expect((await cart.get(SESSION)).lines).toEqual([])
  })

  it('returns structured errors for bad input, unknown lines and unknown tools', async () => {
    const { services: svc, ctx } = services()
    const bad = await runTool('add_to_cart', { items: [{ itemId: ITEMS.yumburger, quantity: 'two' }] }, ctx, svc)
    expect(bad).toMatchObject({ ok: false, output: { error: { code: 'INVALID_INPUT' } } })
    const missing = await runTool('update_cart_line', { lineId: 'nope', quantity: 1 }, ctx, svc)
    expect(missing).toMatchObject({ ok: false, output: { error: { code: 'LINE_NOT_FOUND' } } })
    const unknown = await runTool('delete_database', {}, ctx, svc)
    expect(unknown).toMatchObject({ ok: false, output: { error: { code: 'UNKNOWN_TOOL' } } })
  })

  it('view_cart shows line ids and formatted totals', async () => {
    const { services: svc, ctx, cart } = services()
    await cart.addLine(SESSION, { itemId: ITEMS.yumburger, quantity: 2 })
    const outcome = await runTool('view_cart', {}, ctx, svc)
    expect(outcome).toMatchObject({ ok: true, output: { cart: { itemCount: 2, total: '₱92' } } })
  })
})

describe('tool schemas', () => {
  it('Converse tool specs never expose sessionId to the model', () => {
    const specs = toConverseToolSpecs(kioskTools)
    expect(specs.map((s) => s.toolSpec?.name)).toEqual(kioskTools.map((t) => t.name))
    expect(JSON.stringify(specs)).not.toContain('sessionId')
  })

  it('Gateway schemas require sessionId and only use keywords Gateway supports', () => {
    const allowed = new Set(['type', 'description', 'properties', 'required', 'items'])
    const check = (schema: GatewaySchema) => {
      for (const key of Object.keys(schema)) expect(allowed.has(key)).toBe(true)
      for (const child of Object.values(schema.properties ?? {})) check(child)
      if (schema.items) check(schema.items)
    }
    for (const tool of toGatewayToolSchemas(kioskTools)) {
      expect(tool.inputSchema.required[0]).toBe('sessionId')
      check(tool.inputSchema)
    }
  })
})
