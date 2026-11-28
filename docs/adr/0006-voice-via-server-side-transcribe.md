# 0006: Voice through server-side Amazon Transcribe Streaming

**Status:** Accepted

## Context
The prototype uploaded `webm` audio to OpenAI transcription. Transcribe Streaming accepts PCM,
Ogg-Opus or FLAC, not WebM. Streaming from the browser over WebSocket would need presigned URLs
and event-stream encoding in the client.

## Decision
The browser decodes and resamples the recorded clip to 16 kHz mono 16-bit PCM (Web Audio API) and
posts it (≤ 15 s) to `/api/ai/transcribe`. The server streams it to Transcribe Streaming over
HTTP/2 using its IAM role. Languages are configurable: one code, or several for automatic language
identification (`en-US,tl-PH` where streaming supports it).

## Consequences
- AWS credentials never reach the browser, and limits are enforced server-side.
- There are no live partial captions. That would need browser→Transcribe WebSocket streaming (see roadmap).
- Tagalog/Taglish quality must be checked per region (deployment step 1.3).
