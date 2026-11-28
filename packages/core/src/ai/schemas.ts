import { z } from 'zod'
import type { Tool } from '@aws-sdk/client-bedrock-runtime'
import type { ToolDefinition } from './tools'

type JsonSchema = Record<string, unknown>

function jsonSchema(tool: ToolDefinition): JsonSchema {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(tool.input, { target: 'draft-2020-12' }) as JsonSchema
  return schema
}

/** Bedrock Converse tool specs. `sessionId` is never exposed to the model. */
export function toConverseToolSpecs(tools: ReadonlyArray<ToolDefinition>): Tool[] {
  return tools.map((tool) => ({
    toolSpec: { name: tool.name, description: tool.description, inputSchema: { json: jsonSchema(tool) as never } },
  }))
}

/** The subset of JSON Schema an AgentCore Gateway inline tool schema accepts. */
export interface GatewaySchema {
  type: string
  description?: string
  properties?: Record<string, GatewaySchema>
  required?: string[]
  items?: GatewaySchema
}

function toGatewaySchema(schema: JsonSchema): GatewaySchema {
  const type = Array.isArray(schema.type) ? String(schema.type[0]) : String(schema.type ?? 'object')
  const out: GatewaySchema = { type: type === 'integer' ? 'integer' : type }
  if (typeof schema.description === 'string') out.description = schema.description
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = Object.fromEntries(
      Object.entries(schema.properties as Record<string, JsonSchema>).map(([k, v]) => [k, toGatewaySchema(v)]),
    )
  }
  if (Array.isArray(schema.required) && schema.required.length > 0) out.required = schema.required as string[]
  if (schema.items && typeof schema.items === 'object') out.items = toGatewaySchema(schema.items as JsonSchema)
  return out
}

/**
 * Gateway-facing schemas add `sessionId`. The app injects it from the request;
 * the model never sees or chooses it. Full validation still happens in the
 * Lambda with the zod schema, so the reduced Gateway schema is only a contract.
 */
export function toGatewayToolSchemas(tools: ReadonlyArray<ToolDefinition>) {
  return tools.map((tool) => {
    const base = toGatewaySchema(jsonSchema(tool))
    return {
      name: tool.name,
      description: tool.description,
      inputSchema: {
        ...base,
        properties: { sessionId: { type: 'string', description: 'Kiosk session id (set by the app)' }, ...(base.properties ?? {}) },
        required: ['sessionId', ...(base.required ?? [])],
      } satisfies GatewaySchema,
    }
  })
}
