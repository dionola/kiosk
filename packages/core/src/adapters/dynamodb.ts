/**
 * DynamoDB adapters. One on-demand table, keyed by `pk`/`sk`, with TTL on
 * `expiresAt`. See docs/architecture.md#data-model for the key design.
 */
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { ConversationTurn } from '../ai/conversation'
import type { StoredCart } from '../cart/schema'
import type { Order } from '../orders/schema'
import type { CartRepository, Clock, ConversationRepository, OrderRepository, RateLimitStore } from '../ports'
import { systemClock } from '../ports'
import { DomainError } from '../shared/errors'

export const CART_TTL_SECONDS = 2 * 60 * 60
export const CONVERSATION_TTL_SECONDS = 2 * 60 * 60
export const ORDER_TTL_SECONDS = 90 * 24 * 60 * 60
const MAX_STORED_TURNS = 40

export const keys = {
  cart: (sessionId: string) => ({ pk: `CART#${sessionId}`, sk: 'CART' }),
  order: (orderId: string) => ({ pk: `ORDER#${orderId}`, sk: 'ORDER' }),
  orderCounter: () => ({ pk: 'COUNTER#ORDER', sk: 'COUNTER' }),
  conversation: (sessionId: string) => ({ pk: `CHAT#${sessionId}`, sk: 'CHAT' }),
  rateLimit: (key: string) => ({ pk: `RL#${key}`, sk: 'RL' }),
}

export interface DynamoDeps {
  tableName: string
  client?: DynamoDBDocumentClient
  clock?: Clock
}

export function createDocumentClient(region: string): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(new DynamoDBClient({ region }), {
    marshallOptions: { removeUndefinedValues: true },
  })
}

abstract class DynamoRepository {
  protected readonly table: string
  protected readonly db: DynamoDBDocumentClient
  protected readonly clock: Clock

  constructor(deps: DynamoDeps) {
    this.table = deps.tableName
    this.db = deps.client ?? createDocumentClient(process.env.AWS_REGION ?? 'ap-southeast-1')
    this.clock = deps.clock ?? systemClock
  }

  protected nowSeconds() {
    return Math.floor(this.clock.now().getTime() / 1000)
  }

  /** DynamoDB deletes expired items lazily, so reads must also honour expiresAt. */
  protected isExpired(item: Record<string, unknown> | undefined) {
    return typeof item?.expiresAt === 'number' && item.expiresAt <= this.nowSeconds()
  }
}

export class DynamoCartRepository extends DynamoRepository implements CartRepository {
  async get(sessionId: string): Promise<StoredCart | null> {
    const { Item } = await this.db.send(new GetCommand({ TableName: this.table, Key: keys.cart(sessionId), ConsistentRead: true }))
    if (!Item || this.isExpired(Item)) return null
    return { sessionId, lines: Item.lines ?? [], version: Item.version ?? 0, updatedAt: Item.updatedAt }
  }

  async save(cart: StoredCart, expectedVersion: number): Promise<void> {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { ...keys.cart(cart.sessionId), ...cart, expiresAt: this.nowSeconds() + CART_TTL_SECONDS },
          ConditionExpression: expectedVersion === 0 ? 'attribute_not_exists(pk) OR #v = :zero OR expiresAt <= :now' : '#v = :v',
          ExpressionAttributeNames: { '#v': 'version' },
          ExpressionAttributeValues:
            expectedVersion === 0 ? { ':zero': 0, ':now': this.nowSeconds() } : { ':v': expectedVersion },
        }),
      )
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) throw new DomainError('CART_CONFLICT', 'Cart was changed concurrently')
      throw error
    }
  }

  async delete(sessionId: string): Promise<void> {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: keys.cart(sessionId) }))
  }
}

export class DynamoOrderRepository extends DynamoRepository implements OrderRepository {
  async get(orderId: string): Promise<Order | null> {
    const { Item } = await this.db.send(new GetCommand({ TableName: this.table, Key: keys.order(orderId), ConsistentRead: true }))
    if (!Item) return null
    const { pk: _pk, sk: _sk, expiresAt: _ttl, ...order } = Item
    return order as Order
  }

  async create(order: Order): Promise<void> {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { ...keys.order(order.orderId), ...order, expiresAt: this.nowSeconds() + ORDER_TTL_SECONDS },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      )
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) throw new DomainError('ORDER_CONFLICT', 'Order already exists')
      throw error
    }
  }

  async nextOrderSequence(): Promise<number> {
    const { Attributes } = await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: keys.orderCounter(),
        UpdateExpression: 'ADD #seq :one',
        ExpressionAttributeNames: { '#seq': 'sequence' },
        ExpressionAttributeValues: { ':one': 1 },
        ReturnValues: 'UPDATED_NEW',
      }),
    )
    return Number(Attributes?.sequence ?? 1)
  }
}

export class DynamoConversationRepository extends DynamoRepository implements ConversationRepository {
  async get(sessionId: string): Promise<ConversationTurn[]> {
    const { Item } = await this.db.send(new GetCommand({ TableName: this.table, Key: keys.conversation(sessionId) }))
    if (!Item || this.isExpired(Item)) return []
    return (Item.turns ?? []) as ConversationTurn[]
  }

  async append(sessionId: string, turns: ConversationTurn[]): Promise<void> {
    const turnsSoFar = await this.get(sessionId)
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: {
          ...keys.conversation(sessionId),
          turns: [...turnsSoFar, ...turns].slice(-MAX_STORED_TURNS),
          expiresAt: this.nowSeconds() + CONVERSATION_TTL_SECONDS,
        },
      }),
    )
  }

  async clear(sessionId: string): Promise<void> {
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: keys.conversation(sessionId) }))
  }
}

export class DynamoRateLimitStore extends DynamoRepository implements RateLimitStore {
  async increment(key: string, windowSeconds: number): Promise<number> {
    const { Attributes } = await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: keys.rateLimit(key),
        UpdateExpression: 'ADD #n :one SET expiresAt = if_not_exists(expiresAt, :ttl)',
        ExpressionAttributeNames: { '#n': 'count' },
        ExpressionAttributeValues: { ':one': 1, ':ttl': this.nowSeconds() + windowSeconds * 2 },
        ReturnValues: 'UPDATED_NEW',
      }),
    )
    return Number(Attributes?.count ?? 1)
  }
}
