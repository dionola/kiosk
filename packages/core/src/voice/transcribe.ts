/**
 * Speech-to-text with Amazon Transcribe Streaming. The browser records, converts
 * the clip to 16 kHz mono 16-bit PCM, and uploads it; the server streams it to
 * Transcribe over HTTP/2 using its IAM role. Clips are capped at 15 seconds.
 */
import type { LanguageCode, StartStreamTranscriptionCommandInput } from '@aws-sdk/client-transcribe-streaming'
import { StartStreamTranscriptionCommand, TranscribeStreamingClient } from '@aws-sdk/client-transcribe-streaming'
import { DomainError } from '../shared/errors'

export const PCM_SAMPLE_RATE = 16_000
export const MAX_CLIP_SECONDS = 15
export const MAX_CLIP_BYTES = PCM_SAMPLE_RATE * 2 * MAX_CLIP_SECONDS
const CHUNK_BYTES = 8_192

export interface Transcriber {
  transcribe(pcm: Uint8Array): Promise<string>
}

export interface TranscribeOptions {
  region: string
  /** One code (e.g. "en-US") or several to enable automatic language identification (e.g. "en-US,tl-PH"). */
  languages: string[]
  client?: TranscribeStreamingClient
}

export function validateClip(pcm: Uint8Array) {
  if (pcm.byteLength === 0) throw new DomainError('INVALID_INPUT', 'Audio clip is empty')
  if (pcm.byteLength > MAX_CLIP_BYTES) throw new DomainError('INVALID_INPUT', `Audio clips are limited to ${MAX_CLIP_SECONDS} seconds`)
  if (pcm.byteLength % 2 !== 0) throw new DomainError('INVALID_INPUT', 'Audio must be 16-bit PCM')
}

export function languageSettings(languages: string[]): Partial<StartStreamTranscriptionCommandInput> {
  if (languages.length <= 1) return { LanguageCode: (languages[0] ?? 'en-US') as LanguageCode }
  return { IdentifyLanguage: true, LanguageOptions: languages.join(','), PreferredLanguage: languages[0] as LanguageCode }
}

export class AmazonTranscriber implements Transcriber {
  private readonly client: TranscribeStreamingClient

  constructor(private readonly options: TranscribeOptions) {
    this.client = options.client ?? new TranscribeStreamingClient({ region: options.region })
  }

  async transcribe(pcm: Uint8Array): Promise<string> {
    validateClip(pcm)
    async function* audio() {
      for (let offset = 0; offset < pcm.byteLength; offset += CHUNK_BYTES) {
        yield { AudioEvent: { AudioChunk: pcm.subarray(offset, offset + CHUNK_BYTES) } }
      }
    }
    const response = await this.client.send(
      new StartStreamTranscriptionCommand({
        MediaEncoding: 'pcm',
        MediaSampleRateHertz: PCM_SAMPLE_RATE,
        AudioStream: audio(),
        ...languageSettings(this.options.languages),
      }),
    )
    const parts: string[] = []
    for await (const event of response.TranscriptResultStream ?? []) {
      for (const result of event.TranscriptEvent?.Transcript?.Results ?? []) {
        if (!result.IsPartial) parts.push(result.Alternatives?.[0]?.Transcript ?? '')
      }
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim()
  }
}
