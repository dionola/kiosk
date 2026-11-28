/**
 * The kiosk's AI tool registry: the single source of truth for every tool the
 * model can call. Each tool is a thin adapter from a validated input to a
 * domain service call. The same definitions produce:
 *   - the Bedrock Converse `toolSpec`s the model sees (`toConverseToolSpecs`)
 *   - the AgentCore Gateway Lambda target schema (`toGatewayToolSchemas`)
 *   - the Lambda dispatcher that runs them behind the Gateway (`runTool`)
 */
import { z } from 'zod'
import type { CartService } from '../cart/service'
import type { Cart } from '../cart/schema'
import { MAX_LINE_QUANTITY } from '../cart/schema'
import type { Catalog } from '../menu/catalog'
import { DomainError, isDomainError } from '../shared/errors'
import { formatPeso } from '../shared/money'

export interface ToolContext {
  sessionId: string
}

export interface ToolServices {
  cart: CartService
  catalog: Catalog
}

export interface ToolDefinition<Input = unknown> {
  name: string
  description: string
  input: z.ZodType<Input>
  run(input: Input, ctx: ToolContext, services: ToolServices): Promise<unknown>
}

export type ToolOutcome = { ok: true; output: unknown } | { ok: false; output: { error: { code: string; message: string; details?: unknown } } }

/** Keeps each tool's input fully typed internally, and erases it for the registry. */
function defineTool<Input>(tool: ToolDefinition<Input>): ToolDefinition {
  return tool as unknown as ToolDefinition
}

const Selections = z
  .array(
    z.object({
      groupId: z.string().describe('Option group id from the menu, e.g. "add-drink"'),
      optionIds: z.array(z.string()).describe('Selected option ids within that group'),
    }),
  )
  .describe('Options for this item. Omit groups the customer did not mention; defaults apply automatically.')

const Quantity = z.number().int().min(1).max(MAX_LINE_QUANTITY)

function selectionsToRecord(selections?: Array<{ groupId: string; optionIds: string[] }>) {
  return Object.fromEntries((selections ?? []).map((s) => [s.groupId, s.optionIds]))
}

/** Compact cart view for the model: ids it needs to act, plus readable labels. */
export function summarizeCart(cart: Cart) {
  return {
    lines: cart.lines.map((l) => ({
      lineId: l.lineId,
      itemId: l.itemId,
      name: l.name,
      quantity: l.quantity,
      options: l.selections.map((s) => `${s.groupName}: ${s.optionName}`),
      ...(l.spicyPieces !== undefined ? { spicyPieces: l.spicyPieces } : {}),
      lineTotal: formatPeso(l.lineTotal),
    })),
    itemCount: cart.itemCount,
    total: formatPeso(cart.total),
  }
}

function errorJson(error: unknown) {
  if (isDomainError(error)) return error.toJSON()
  return { code: 'INTERNAL', message: 'Tool failed unexpectedly' }
}

export const kioskTools = [
  defineTool({
    name: 'view_cart',
    description: 'Returns the current cart with line ids. Use it when you need fresh line ids before changing the cart.',
    input: z.object({}),
    run: async (_input, ctx, s) => ({ cart: summarizeCart(await s.cart.get(ctx.sessionId)) }),
  }),
  defineTool({
    name: 'add_to_cart',
    description:
      'Adds one or more menu items to the cart. Use exact itemId, groupId and optionId values from the menu. ' +
      'Add one entry per distinct item. Drinks or fries that are options of an item go in that item\'s selections, not as separate items. ' +
      'Each entry succeeds or fails independently; read the per-item results and ask the customer about any failures.',
    input: z.object({
      items: z
        .array(
          z.object({
            itemId: z.string().describe('Menu item id'),
            quantity: Quantity,
            selections: Selections.optional(),
            spicyPieces: z
              .number()
              .int()
              .min(0)
              .optional()
              .describe('Only for multi-piece Chickenjoy items: how many pieces should be spicy'),
          }),
        )
        .min(1)
        .max(10),
    }),
    run: async (input, ctx, s) => {
      const results: unknown[] = []
      let cart: Cart | undefined
      for (const item of input.items) {
        try {
          const res = await s.cart.addLine(ctx.sessionId, {
            itemId: item.itemId,
            quantity: item.quantity,
            selections: selectionsToRecord(item.selections),
            ...(item.spicyPieces !== undefined ? { spicyPieces: item.spicyPieces } : {}),
          })
          cart = res.cart
          results.push({ itemId: item.itemId, ok: true, lineId: res.lineId })
        } catch (error) {
          results.push({ itemId: item.itemId, ok: false, error: errorJson(error) })
        }
      }
      return { results, cart: summarizeCart(cart ?? (await s.cart.get(ctx.sessionId))) }
    },
  }),
  defineTool({
    name: 'update_cart_line',
    description:
      'Changes one existing cart line: its quantity, its options, or its spicy split. Quantity 0 removes the line. ' +
      'Passing selections replaces all options of the line.',
    input: z.object({
      lineId: z.string().describe('lineId from the cart'),
      quantity: z.number().int().min(0).max(MAX_LINE_QUANTITY).optional(),
      selections: Selections.optional(),
      spicyPieces: z.number().int().min(0).optional(),
    }),
    run: async (input, ctx, s) => {
      const cart = await s.cart.updateLine(ctx.sessionId, input.lineId, {
        ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
        ...(input.selections ? { selections: selectionsToRecord(input.selections) } : {}),
        ...(input.spicyPieces !== undefined ? { spicyPieces: input.spicyPieces } : {}),
      })
      return { cart: summarizeCart(cart) }
    },
  }),
  defineTool({
    name: 'remove_from_cart',
    description: 'Removes specific cart lines by lineId. If the customer is ambiguous about which line, ask first.',
    input: z.object({ lineIds: z.array(z.string()).min(1).max(30) }),
    run: async (input, ctx, s) => {
      let cart: Cart | undefined
      for (const lineId of input.lineIds) cart = await s.cart.removeLine(ctx.sessionId, lineId)
      return { cart: summarizeCart(cart ?? (await s.cart.get(ctx.sessionId))) }
    },
  }),
  defineTool({
    name: 'clear_cart',
    description: 'Removes everything from the cart. Only use when the customer clearly asks to start over or cancel everything.',
    input: z.object({}),
    run: async (_input, ctx, s) => ({ cart: summarizeCart(await s.cart.clear(ctx.sessionId)) }),
  }),
] as const satisfies ReadonlyArray<ToolDefinition>

export const kioskToolNames = kioskTools.map((t) => t.name)

export function findTool(name: string): ToolDefinition | undefined {
  return kioskTools.find((t) => t.name === name)
}

/** Validates input and runs a tool. Domain failures become structured errors the model can read. */
export async function runTool(name: string, rawInput: unknown, ctx: ToolContext, services: ToolServices): Promise<ToolOutcome> {
  const tool = findTool(name)
  if (!tool) return { ok: false, output: { error: { code: 'UNKNOWN_TOOL', message: `No tool named ${name}` } } }
  const parsed = tool.input.safeParse(rawInput ?? {})
  if (!parsed.success) {
    return {
      ok: false,
      output: {
        error: new DomainError('INVALID_INPUT', 'Tool input did not match the schema', {
          issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        }).toJSON(),
      },
    }
  }
  try {
    return { ok: true, output: await tool.run(parsed.data, ctx, services) }
  } catch (error) {
    if (!isDomainError(error)) console.error(`tool ${name} failed`, error)
    return { ok: false, output: { error: errorJson(error) } }
  }
}
