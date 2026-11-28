import { PCM_SAMPLE_RATE } from '@kiosk/core'

/**
 * Converts a MediaRecorder clip (webm/opus, mp4/aac, ...) into 16 kHz mono
 * 16-bit little-endian PCM, the format Amazon Transcribe Streaming expects.
 */
export async function toPcm16(blob: Blob): Promise<ArrayBuffer> {
  const decoder = new AudioContext()
  try {
    const decoded = await decoder.decodeAudioData(await blob.arrayBuffer())
    const frames = Math.ceil(decoded.duration * PCM_SAMPLE_RATE)
    const offline = new OfflineAudioContext(1, Math.max(frames, 1), PCM_SAMPLE_RATE)
    const source = offline.createBufferSource()
    source.buffer = decoded
    source.connect(offline.destination)
    source.start()
    const rendered = await offline.startRendering()
    return floatTo16BitPcm(rendered.getChannelData(0))
  } finally {
    void decoder.close()
  }
}

export function floatTo16BitPcm(samples: Float32Array): ArrayBuffer {
  const view = new DataView(new ArrayBuffer(samples.length * 2))
  samples.forEach((sample, i) => {
    const s = Math.max(-1, Math.min(1, sample))
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  })
  return view.buffer
}
