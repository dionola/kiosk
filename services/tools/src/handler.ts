/**
 * AgentCore Gateway → Lambda target.
 *
 * Gateway invokes this function with the tool arguments as the event and the
 * qualified tool name (`<target>___<tool>`) in the client context. The return
 * value (a ToolOutcome) is sent back to the agent as the MCP tool result.
 * This is the same `runTool` the in-process executor uses, so tool behaviour
 * is identical locally and in AWS.
 */
import type { Container, ToolOutcome } from '@kiosk/core/server'
import { createContainer, GATEWAY_TOOL_SEPARATOR, isValidSessionId, readConfig, runTool } from '@kiosk/core/server'

export interface LambdaContext {
  awsRequestId?: string
  clientContext?: { custom?: Record<string, unknown>; Custom?: Record<string, unknown> } | null
}

export function toolNameFrom(context: LambdaContext): string | undefined {
  const custom = context.clientContext?.custom ?? context.clientContext?.Custom
  const qualified = custom?.bedrockAgentCoreToolName
  if (typeof qualified !== 'string') return undefined
  const index = qualified.indexOf(GATEWAY_TOOL_SEPARATOR)
  return index >= 0 ? qualified.slice(index + GATEWAY_TOOL_SEPARATOR.length) : qualified
}

export function createHandler(getContainer: () => Container) {
  return async function handler(event: Record<string, unknown> | null, context: LambdaContext): Promise<ToolOutcome> {
    const started = Date.now()
    const tool = toolNameFrom(context)
    const { sessionId, ...input } = event ?? {}

    let outcome: ToolOutcome
    if (!tool) {
      outcome = { ok: false, output: { error: { code: 'UNKNOWN_TOOL', message: 'Missing tool name in Gateway context' } } }
    } else if (!isValidSessionId(sessionId)) {
      outcome = { ok: false, output: { error: { code: 'INVALID_INPUT', message: 'A valid sessionId is required' } } }
    } else {
      const container = getContainer()
      outcome = await runTool(tool, input, { sessionId }, { cart: container.cart, catalog: container.catalog })
    }

    console.log(
      JSON.stringify({
        event: 'tool_call',
        tool,
        ok: outcome.ok,
        error: outcome.ok ? undefined : outcome.output.error.code,
        ms: Date.now() - started,
        requestId: context.awsRequestId,
      }),
    )
    return outcome
  }
}

let container: Container | undefined

// Reuse clients and the parsed menu across warm invocations.
export const handler = createHandler(() => (container ??= createContainer(readConfig())))
