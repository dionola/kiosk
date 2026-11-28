/**
 * Composition root: builds the services from config. Both the web app and the
 * Gateway tools Lambda use this, so they share exactly the same wiring.
 */
import { OrderingAgent } from './ai/agent'
import type { ToolExecutor } from './ai/executor'
import { LocalToolExecutor } from './ai/executor'
import { GatewayToolExecutor } from './ai/gateway-executor'
import type { ModelClient } from './ai/model'
import { BedrockConverseModel } from './ai/model'
import { CartService } from './cart/service'
import type { KioskConfig } from './config'
import { readConfig } from './config'
import { MemoryCartRepository, MemoryConversationRepository, MemoryOrderRepository, MemoryRateLimitStore } from './adapters/memory'
import {
  createDocumentClient,
  DynamoCartRepository,
  DynamoConversationRepository,
  DynamoOrderRepository,
  DynamoRateLimitStore,
} from './adapters/dynamodb'
import type { Catalog } from './menu/catalog'
import { loadCatalog } from './menu/load'
import { OrderService } from './orders/service'
import type { CartRepository, ConversationRepository, OrderRepository, RateLimitStore } from './ports'
import { RateLimiter } from './ratelimit/service'
import type { Transcriber } from './voice/transcribe'
import { AmazonTranscriber } from './voice/transcribe'

export interface Repositories {
  carts: CartRepository
  orders: OrderRepository
  conversations: ConversationRepository
  rateLimits: RateLimitStore
}

export interface Container {
  config: KioskConfig
  catalog: Catalog
  repos: Repositories
  cart: CartService
  orders: OrderService
  rateLimiter: RateLimiter
  agent: OrderingAgent | null
  transcriber: Transcriber | null
}

export function createRepositories(config: KioskConfig): Repositories {
  if (config.KIOSK_STORE === 'dynamodb') {
    const deps = { tableName: config.KIOSK_TABLE_NAME!, client: createDocumentClient(config.AWS_REGION) }
    return {
      carts: new DynamoCartRepository(deps),
      orders: new DynamoOrderRepository(deps),
      conversations: new DynamoConversationRepository(deps),
      rateLimits: new DynamoRateLimitStore(deps),
    }
  }
  return {
    carts: new MemoryCartRepository(),
    orders: new MemoryOrderRepository(),
    conversations: new MemoryConversationRepository(),
    rateLimits: new MemoryRateLimitStore(),
  }
}

export interface ContainerOverrides {
  repos?: Repositories
  model?: ModelClient
  executor?: ToolExecutor
  transcriber?: Transcriber | null
}

export function createContainer(config: KioskConfig = readConfig(), overrides: ContainerOverrides = {}): Container {
  const catalog = loadCatalog()
  const repos = overrides.repos ?? createRepositories(config)
  const cart = new CartService({ carts: repos.carts, catalog })
  const orders = new OrderService({ carts: repos.carts, orders: repos.orders, catalog })

  let agent: OrderingAgent | null = null
  if (config.KIOSK_AI === 'bedrock' || overrides.model) {
    const model =
      overrides.model ??
      new BedrockConverseModel({
        region: config.AWS_REGION,
        modelId: config.BEDROCK_MODEL_ID,
        maxTokens: config.BEDROCK_MAX_TOKENS,
        ...(config.BEDROCK_ADDITIONAL_FIELDS ? { additionalModelRequestFields: JSON.parse(config.BEDROCK_ADDITIONAL_FIELDS) } : {}),
      })
    const executor =
      overrides.executor ??
      (config.KIOSK_TOOL_EXECUTOR === 'gateway'
        ? new GatewayToolExecutor({ gatewayUrl: config.KIOSK_GATEWAY_URL!, region: config.AWS_REGION, targetName: config.KIOSK_GATEWAY_TARGET })
        : new LocalToolExecutor({ cart, catalog }))
    agent = new OrderingAgent({
      model,
      executor,
      conversations: repos.conversations,
      cart,
      catalog,
      log: (event) => console.log(JSON.stringify(event)),
    })
  }

  const transcriber =
    overrides.transcriber !== undefined
      ? overrides.transcriber
      : config.KIOSK_VOICE === 'transcribe'
        ? new AmazonTranscriber({ region: config.AWS_REGION, languages: config.TRANSCRIBE_LANGUAGES.split(',').map((l) => l.trim()) })
        : null

  return { config, catalog, repos, cart, orders, rateLimiter: new RateLimiter(repos.rateLimits), agent, transcriber }
}
