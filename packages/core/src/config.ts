import { z } from 'zod'

/**
 * Runtime configuration, read from environment variables once.
 * Local development needs none of them: everything defaults to in-memory
 * adapters and the in-process tool executor.
 */
const ConfigSchema = z.object({
  AWS_REGION: z.string().default('ap-southeast-1'),
  /** Overrides AWS_REGION (Amplify reserves the AWS_ prefix for its own variables). */
  KIOSK_REGION: z.string().optional(),
  /** "memory" (local dev/tests) or "dynamodb". */
  KIOSK_STORE: z.enum(['memory', 'dynamodb']).default('memory'),
  KIOSK_TABLE_NAME: z.string().optional(),
  /** "local" runs tools in-process; "gateway" calls AgentCore Gateway. */
  KIOSK_TOOL_EXECUTOR: z.enum(['local', 'gateway']).default('local'),
  KIOSK_GATEWAY_URL: z.string().url().optional(),
  KIOSK_GATEWAY_TARGET: z.string().default('kiosk-tools'),
  /** "bedrock" or "disabled" (AI chat returns 503; tap-to-order keeps working). */
  KIOSK_AI: z.enum(['bedrock', 'disabled']).default('bedrock'),
  BEDROCK_MODEL_ID: z.string().default('anthropic.claude-haiku-5-5'),
  BEDROCK_MAX_TOKENS: z.coerce.number().int().positive().default(2048),
  /** Optional JSON passed through Converse additionalModelRequestFields. */
  BEDROCK_ADDITIONAL_FIELDS: z.string().optional(),
  KIOSK_VOICE: z.enum(['transcribe', 'disabled']).default('transcribe'),
  TRANSCRIBE_LANGUAGES: z.string().default('en-US'),
})

export type KioskConfig = z.infer<typeof ConfigSchema>

export function readConfig(env: Record<string, string | undefined> = process.env): KioskConfig {
  const config = ConfigSchema.parse(env)
  if (config.KIOSK_REGION) config.AWS_REGION = config.KIOSK_REGION
  if (config.KIOSK_STORE === 'dynamodb' && !config.KIOSK_TABLE_NAME) {
    throw new Error('KIOSK_TABLE_NAME is required when KIOSK_STORE=dynamodb')
  }
  if (config.KIOSK_TOOL_EXECUTOR === 'gateway' && !config.KIOSK_GATEWAY_URL) {
    throw new Error('KIOSK_GATEWAY_URL is required when KIOSK_TOOL_EXECUTOR=gateway')
  }
  return config
}
