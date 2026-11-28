import type { ContentBlock, ConverseCommandOutput, Message, SystemContentBlock, Tool } from '@aws-sdk/client-bedrock-runtime'
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime'

export interface ModelRequest {
  system: string
  tools: Tool[]
  messages: Message[]
}

export interface ModelResponse {
  message: Message
  stopReason: string
  usage?: { inputTokens?: number; outputTokens?: number; cacheReadInputTokens?: number; cacheWriteInputTokens?: number }
}

/** The agent depends on this interface, so tests and evals can swap in a scripted model. */
export interface ModelClient {
  converse(request: ModelRequest): Promise<ModelResponse>
}

export interface BedrockModelOptions {
  region: string
  modelId: string
  maxTokens?: number
  /** Extra model-native fields passed through Converse `additionalModelRequestFields`. */
  additionalModelRequestFields?: Record<string, unknown>
  client?: BedrockRuntimeClient
}

/** Amazon Bedrock Converse API. Auth comes from the IAM role of the runtime; there is no API key. */
export class BedrockConverseModel implements ModelClient {
  private readonly client: BedrockRuntimeClient

  constructor(private readonly options: BedrockModelOptions) {
    this.client =
      options.client ?? new BedrockRuntimeClient({ region: options.region, maxAttempts: 3, requestHandler: { requestTimeout: 25_000 } })
  }

  async converse(request: ModelRequest): Promise<ModelResponse> {
    const system: SystemContentBlock[] = [{ text: request.system }, { cachePoint: { type: 'default' } }]
    const tools: Tool[] = [...request.tools, { cachePoint: { type: 'default' } }]
    const output: ConverseCommandOutput = await this.client.send(
      new ConverseCommand({
        modelId: this.options.modelId,
        system,
        messages: request.messages,
        toolConfig: { tools },
        inferenceConfig: { maxTokens: this.options.maxTokens ?? 2048 },
        ...(this.options.additionalModelRequestFields
          ? { additionalModelRequestFields: this.options.additionalModelRequestFields as never }
          : {}),
      }),
    )
    const message = output.output?.message
    if (!message) throw new Error('Bedrock returned no message')
    return {
      message,
      stopReason: output.stopReason ?? 'end_turn',
      usage: {
        inputTokens: output.usage?.inputTokens,
        outputTokens: output.usage?.outputTokens,
        cacheReadInputTokens: output.usage?.cacheReadInputTokens,
        cacheWriteInputTokens: output.usage?.cacheWriteInputTokens,
      },
    }
  }
}

export function textOf(content: ContentBlock[] | undefined): string {
  return (content ?? [])
    .map((block) => ('text' in block && typeof block.text === 'string' ? block.text : ''))
    .join('')
    .trim()
}
