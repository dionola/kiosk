import { createContainer, readConfig } from '@kiosk/core/server'
import { describe, expect, it } from 'vitest'
import { createHandler, toolNameFrom } from '../src/handler'

const SESSION = 'session_lambda_0123456789'
const container = createContainer(readConfig({ KIOSK_AI: 'disabled', KIOSK_VOICE: 'disabled' }))
const handler = createHandler(() => container)
const ctx = (tool: string) => ({ awsRequestId: 'req-1', clientContext: { custom: { bedrockAgentCoreToolName: `kiosk-tools___${tool}` } } })

describe('Gateway tools Lambda', () => {
  it('reads the tool name from the Gateway client context', () => {
    expect(toolNameFrom(ctx('add_to_cart'))).toBe('add_to_cart')
    expect(toolNameFrom({ clientContext: { Custom: { bedrockAgentCoreToolName: 't___view_cart' } } })).toBe('view_cart')
    expect(toolNameFrom({})).toBeUndefined()
  })

  it('runs the tool for the given session', async () => {
    const outcome = await handler({ sessionId: SESSION, items: [{ itemId: 'yumburger', quantity: 2 }] }, ctx('add_to_cart'))
    expect(outcome.ok).toBe(true)
    expect((await container.cart.get(SESSION)).itemCount).toBe(2)
  })

  it('rejects calls without a valid session id', async () => {
    const outcome = await handler({ items: [] }, ctx('view_cart'))
    expect(outcome).toMatchObject({ ok: false, output: { error: { code: 'INVALID_INPUT' } } })
  })

  it('rejects calls without a tool name', async () => {
    const outcome = await handler({ sessionId: SESSION }, {})
    expect(outcome).toMatchObject({ ok: false, output: { error: { code: 'UNKNOWN_TOOL' } } })
  })
})
