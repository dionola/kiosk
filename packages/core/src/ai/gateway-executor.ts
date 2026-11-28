/**
 * Runs tools through Amazon Bedrock AgentCore Gateway (MCP over streamable HTTP).
 * Requests are SigV4-signed with the caller's IAM role (Gateway authorizer AWS_IAM),
 * so no client secret or token exchange is involved.
 */
import { Sha256 } from '@aws-crypto/sha256-js'
import { defaultProvider } from '@aws-sdk/credential-provider-node'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { HttpRequest } from '@smithy/protocol-http'
import { SignatureV4 } from '@smithy/signature-v4'
import type { AwsCredentialIdentityProvider } from '@smithy/types'
import type { ToolExecutor } from './executor'
import type { ToolContext, ToolOutcome } from './tools'

export interface GatewayExecutorOptions {
  gatewayUrl: string
  region: string
  /** Gateway target name; Gateway exposes tools as `${targetName}___${toolName}`. */
  targetName: string
  credentials?: AwsCredentialIdentityProvider
}

export const GATEWAY_TOOL_SEPARATOR = '___'

export function signedFetch(region: string, credentials: AwsCredentialIdentityProvider): typeof fetch {
  const signer = new SignatureV4({ service: 'bedrock-agentcore', region, credentials, sha256: Sha256 })
  return async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const headers: Record<string, string> = { host: url.host }
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value
    })
    const body = typeof init?.body === 'string' ? init.body : undefined
    const signed = await signer.sign(
      new HttpRequest({
        method: init?.method ?? 'GET',
        protocol: url.protocol,
        hostname: url.hostname,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers,
        body,
      }),
    )
    return fetch(url, { ...init, headers: signed.headers as Record<string, string> })
  }
}

export class GatewayToolExecutor implements ToolExecutor {
  private client: Promise<Client> | undefined

  constructor(private readonly options: GatewayExecutorOptions) {}

  private connect(): Promise<Client> {
    this.client ??= (async () => {
      const transport = new StreamableHTTPClientTransport(new URL(this.options.gatewayUrl), {
        fetch: signedFetch(this.options.region, this.options.credentials ?? defaultProvider()),
      })
      const client = new Client({ name: 'kiosk-web', version: '1.0.0' })
      await client.connect(transport)
      return client
    })().catch((error) => {
      this.client = undefined
      throw error
    })
    return this.client
  }

  async execute(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
    const args = { ...(input && typeof input === 'object' ? input : {}), sessionId: ctx.sessionId }
    try {
      const client = await this.connect()
      const result = await client.callTool({ name: `${this.options.targetName}${GATEWAY_TOOL_SEPARATOR}${name}`, arguments: args })
      return parseGatewayResult(result)
    } catch (error) {
      // Drop the cached session so the next call reconnects.
      this.client = undefined
      console.error(`gateway tool ${name} failed`, error)
      return { ok: false, output: { error: { code: 'TOOL_UNAVAILABLE', message: 'The ordering system is temporarily unavailable' } } }
    }
  }
}

/** The Lambda target returns a ToolOutcome; Gateway wraps it in an MCP text content block. */
export function parseGatewayResult(result: unknown): ToolOutcome {
  const r = result as { isError?: boolean; content?: Array<{ type: string; text?: string }>; structuredContent?: unknown }
  const text = r.content?.find((c) => c.type === 'text')?.text
  let payload: unknown = r.structuredContent
  if (payload === undefined && text !== undefined) {
    try {
      payload = JSON.parse(text)
    } catch {
      payload = text
    }
  }
  if (payload && typeof payload === 'object' && 'ok' in payload && 'output' in payload) return payload as ToolOutcome
  if (r.isError) return { ok: false, output: { error: { code: 'TOOL_ERROR', message: typeof payload === 'string' ? payload : 'Tool error' } } }
  return { ok: true, output: payload }
}
