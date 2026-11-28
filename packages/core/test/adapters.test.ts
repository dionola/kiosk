import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb'
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { describe, expect, it, vi } from 'vitest'
import {
  DynamoCartRepository,
  DynamoConversationRepository,
  DynamoOrderRepository,
  DynamoRateLimitStore,
} from '../src/adapters/dynamodb'
import { parseGatewayResult, signedFetch } from '../src/ai/gateway-executor'
import { readConfig } from '../src/config'
import { AmazonTranscriber, languageSettings, MAX_CLIP_BYTES, validateClip } from '../src/voice/transcribe'
import { fixedClock, SESSION } from './fixtures'

type Sent = { name: string; input: Record<string, any> }

function fakeDb(respond: (cmd: Sent) => unknown = () => ({})) {
  const sent: Sent[] = []
  const client = {
    send: vi.fn(async (command: { constructor: { name: string }; input: Record<string, any> }) => {
      const cmd = { name: command.constructor.name, input: command.input }
      sent.push(cmd)
      return respond(cmd)
    }),
  } as unknown as DynamoDBDocumentClient
  return { client, sent }
}

const deps = (client: DynamoDBDocumentClient) => ({ tableName: 'Kiosk', client, clock: fixedClock('2026-11-28T10:00:00Z') })
const NOW = Date.parse('2026-11-28T10:00:00Z') / 1000

describe('DynamoDB adapters', () => {
  it('cart save uses an optimistic-concurrency condition and a 2h TTL', async () => {
    const { client, sent } = fakeDb()
    const repo = new DynamoCartRepository(deps(client))
    await repo.save({ sessionId: SESSION, lines: [], version: 4, updatedAt: 'x' }, 3)
    expect(sent[0]).toMatchObject({
      name: 'PutCommand',
      input: { TableName: 'Kiosk', ConditionExpression: '#v = :v', ExpressionAttributeValues: { ':v': 3 } },
    })
    expect(sent[0]!.input.Item).toMatchObject({ pk: `CART#${SESSION}`, sk: 'CART', expiresAt: NOW + 7200 })
  })

  it('maps a failed condition to CART_CONFLICT', async () => {
    const { client } = fakeDb(() => {
      throw new ConditionalCheckFailedException({ message: 'failed', $metadata: {} })
    })
    await expect(
      new DynamoCartRepository(deps(client)).save({ sessionId: SESSION, lines: [], version: 1, updatedAt: 'x' }, 0),
    ).rejects.toMatchObject({ code: 'CART_CONFLICT' })
  })

  it('treats an expired-but-not-yet-deleted cart as empty', async () => {
    const { client } = fakeDb(() => ({ Item: { lines: [{ lineId: 'a' }], version: 2, expiresAt: NOW - 1 } }))
    expect(await new DynamoCartRepository(deps(client)).get(SESSION)).toBeNull()
  })

  it('creates orders only if the id is new, and maps the conflict', async () => {
    const { client, sent } = fakeDb(() => {
      throw new ConditionalCheckFailedException({ message: 'failed', $metadata: {} })
    })
    await expect(new DynamoOrderRepository(deps(client)).create({ orderId: 'o1' } as never)).rejects.toMatchObject({
      code: 'ORDER_CONFLICT',
    })
    expect(sent[0]!.input.ConditionExpression).toBe('attribute_not_exists(pk)')
  })

  it('increments counters atomically', async () => {
    const { client, sent } = fakeDb(() => ({ Attributes: { count: 3, sequence: 7 } }))
    expect(await new DynamoRateLimitStore(deps(client)).increment('k', 60)).toBe(3)
    expect(await new DynamoOrderRepository(deps(client)).nextOrderSequence()).toBe(7)
    expect(sent.map((s) => s.input.UpdateExpression)).toEqual(['ADD #n :one SET expiresAt = if_not_exists(expiresAt, :ttl)', 'ADD #seq :one'])
  })

  it('caps stored conversation history', async () => {
    const turns = Array.from({ length: 40 }, (_, n) => ({ role: 'user' as const, text: `${n}`, at: 'x' }))
    const { client, sent } = fakeDb((cmd) => (cmd.name === 'GetCommand' ? { Item: { turns, expiresAt: NOW + 100 } } : {}))
    await new DynamoConversationRepository(deps(client)).append(SESSION, [{ role: 'assistant', text: 'new', at: 'x' }])
    const stored = sent.find((s) => s.name === 'PutCommand')!.input.Item.turns
    expect(stored).toHaveLength(40)
    expect(stored.at(-1).text).toBe('new')
  })
})

describe('AgentCore Gateway client', () => {
  it('unwraps the Lambda ToolOutcome from the MCP text content', () => {
    const outcome = { ok: false, output: { error: { code: 'LINE_NOT_FOUND', message: 'x' } } }
    expect(parseGatewayResult({ content: [{ type: 'text', text: JSON.stringify(outcome) }] })).toEqual(outcome)
    expect(parseGatewayResult({ isError: true, content: [{ type: 'text', text: 'boom' }] })).toMatchObject({
      ok: false,
      output: { error: { code: 'TOOL_ERROR', message: 'boom' } },
    })
  })

  it('SigV4-signs requests for the bedrock-agentcore service', async () => {
    const fetchMock = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)
    const credentials = async () => ({ accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret' })
    await signedFetch('ap-southeast-1', credentials)('https://gw.example.com/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"jsonrpc":"2.0"}',
    })
    const headers = (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].headers as Record<string, string>
    expect(headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/ap-southeast-1\/bedrock-agentcore\/aws4_request/)
    vi.unstubAllGlobals()
  })
})

describe('Transcribe', () => {
  it('validates clips', () => {
    expect(() => validateClip(new Uint8Array(0))).toThrow(/empty/)
    expect(() => validateClip(new Uint8Array(MAX_CLIP_BYTES + 2))).toThrow(/15 seconds/)
    expect(() => validateClip(new Uint8Array(3))).toThrow(/16-bit/)
  })

  it('uses one language code, or language identification for several', () => {
    expect(languageSettings(['en-US'])).toEqual({ LanguageCode: 'en-US' })
    expect(languageSettings(['en-US', 'tl-PH'])).toMatchObject({ IdentifyLanguage: true, LanguageOptions: 'en-US,tl-PH' })
  })

  it('streams PCM and joins final (non-partial) results', async () => {
    let chunks = 0
    const client = {
      send: vi.fn(async (command: { input: { AudioStream: AsyncIterable<unknown> } }) => {
        for await (const _ of command.input.AudioStream) chunks++
        return {
          TranscriptResultStream: (async function* () {
            yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: true, Alternatives: [{ Transcript: 'gusto' }] }] } } }
            yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: false, Alternatives: [{ Transcript: 'Gusto ko ng' }] }] } } }
            yield { TranscriptEvent: { Transcript: { Results: [{ IsPartial: false, Alternatives: [{ Transcript: 'dalawang Chickenjoy' }] }] } } }
          })(),
        }
      }),
    }
    const transcriber = new AmazonTranscriber({ region: 'ap-southeast-1', languages: ['en-US'], client: client as never })
    expect(await transcriber.transcribe(new Uint8Array(20_000))).toBe('Gusto ko ng dalawang Chickenjoy')
    expect(chunks).toBe(3)
  })
})

describe('config', () => {
  it('defaults to fully local, in-memory operation', () => {
    expect(readConfig({})).toMatchObject({ KIOSK_STORE: 'memory', KIOSK_TOOL_EXECUTOR: 'local', AWS_REGION: 'ap-southeast-1' })
  })

  it('fails fast on incomplete AWS configuration', () => {
    expect(() => readConfig({ KIOSK_STORE: 'dynamodb' })).toThrow(/KIOSK_TABLE_NAME/)
    expect(() => readConfig({ KIOSK_TOOL_EXECUTOR: 'gateway' })).toThrow(/KIOSK_GATEWAY_URL/)
  })
})
