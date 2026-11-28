/**
 * The ordering agent: one customer message in, one reply out.
 *
 * Loop: call the model → run every requested tool → send all results back →
 * repeat until the model answers in text (bounded by maxIterations).
 * The model proposes changes; the tools (domain services) decide.
 */
import type { ContentBlock, Message } from '@aws-sdk/client-bedrock-runtime'
import type { Cart } from '../cart/schema'
import type { CartService } from '../cart/service'
import type { Catalog } from '../menu/catalog'
import type { Clock, ConversationRepository } from '../ports'
import { systemClock } from '../ports'
import { DomainError } from '../shared/errors'
import type { ConversationTurn } from './conversation'
import { HISTORY_TURNS, MAX_USER_MESSAGE_CHARS } from './conversation'
import type { ToolExecutor } from './executor'
import type { ModelClient } from './model'
import { textOf } from './model'
import { buildSystemPrompt, buildUserMessage } from './prompt'
import { toConverseToolSpecs } from './schemas'
import { kioskTools } from './tools'

export interface ToolCallRecord {
  name: string
  ok: boolean
  error?: string
}

export interface AgentReply {
  reply: string
  cart: Cart
  toolCalls: ToolCallRecord[]
  usage: { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; modelCalls: number }
  degraded: boolean
}

export interface OrderingAgentDeps {
  model: ModelClient
  executor: ToolExecutor
  conversations: ConversationRepository
  cart: CartService
  catalog: Catalog
  clock?: Clock
  maxIterations?: number
  log?: (event: Record<string, unknown>) => void
}

const FALLBACK_REPLY =
  "Sorry, I'm having trouble right now. You can still order by tapping items on the menu. / Pasensya na, may problema ako ngayon. Puwede pa rin kayong umorder gamit ang menu."

export class OrderingAgent {
  private readonly clock: Clock
  private readonly maxIterations: number
  private readonly system: string
  private readonly tools = toConverseToolSpecs(kioskTools)

  constructor(private readonly deps: OrderingAgentDeps) {
    this.clock = deps.clock ?? systemClock
    this.maxIterations = deps.maxIterations ?? 4
    this.system = buildSystemPrompt(deps.catalog)
  }

  async respond(sessionId: string, customerText: string): Promise<AgentReply> {
    const text = customerText.trim()
    if (!text) throw new DomainError('INVALID_INPUT', 'Message is empty')
    if (text.length > MAX_USER_MESSAGE_CHARS) {
      throw new DomainError('INVALID_INPUT', `Message is longer than ${MAX_USER_MESSAGE_CHARS} characters`)
    }

    const history = (await this.deps.conversations.get(sessionId)).slice(-HISTORY_TURNS)
    const messages: Message[] = [
      ...history.map((turn) => ({ role: turn.role, content: [{ text: turn.text }] }) as Message),
      { role: 'user', content: [{ text: buildUserMessage(await this.deps.cart.get(sessionId), text) }] },
    ]

    const toolCalls: ToolCallRecord[] = []
    const usage = { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, modelCalls: 0 }
    let reply = ''
    let degraded = false

    try {
      for (let i = 0; i < this.maxIterations; i++) {
        const response = await this.deps.model.converse({ system: this.system, tools: this.tools, messages })
        usage.modelCalls++
        usage.inputTokens += response.usage?.inputTokens ?? 0
        usage.outputTokens += response.usage?.outputTokens ?? 0
        usage.cacheReadInputTokens += response.usage?.cacheReadInputTokens ?? 0
        // The assistant message goes back unchanged (including any reasoning blocks).
        messages.push(response.message)

        const toolUses = (response.message.content ?? []).flatMap((b) => (b.toolUse ? [b.toolUse] : []))
        if (response.stopReason !== 'tool_use' || toolUses.length === 0) {
          reply = textOf(response.message.content)
          break
        }

        // Run every tool the model asked for, then return all results in one message.
        const results: ContentBlock[] = []
        for (const toolUse of toolUses) {
          const outcome = await this.deps.executor.execute(toolUse.name ?? '', toolUse.input, { sessionId })
          toolCalls.push({
            name: toolUse.name ?? '',
            ok: outcome.ok,
            ...(outcome.ok ? {} : { error: outcome.output.error.code }),
          })
          results.push({
            toolResult: {
              toolUseId: toolUse.toolUseId,
              content: [{ json: outcome.output as never }],
              status: outcome.ok ? 'success' : 'error',
            },
          })
        }
        messages.push({ role: 'user', content: results })
      }
    } catch (error) {
      console.error('ordering agent failed', error)
      degraded = true
    }

    if (!reply) {
      degraded = true
      reply = FALLBACK_REPLY
    }

    const at = this.clock.now().toISOString()
    const turns: ConversationTurn[] = [
      { role: 'user', text, at },
      { role: 'assistant', text: reply, at },
    ]
    await this.deps.conversations.append(sessionId, turns)

    const cart = await this.deps.cart.get(sessionId)
    this.deps.log?.({ event: 'ai_turn', sessionId, toolCalls, usage, degraded })
    return { reply, cart, toolCalls, usage, degraded }
  }

  reset(sessionId: string): Promise<void> {
    return this.deps.conversations.clear(sessionId)
  }
}
