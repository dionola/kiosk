import { MAX_CLIP_SECONDS, MAX_USER_MESSAGE_CHARS } from '@kiosk/core'
import type { KeyboardEvent } from 'react'

interface VoiceOrderControlsProps {
  input: string
  loading: boolean
  recording: boolean
  transcribing: boolean
  voiceSupported: boolean
  status: string | null
  onInputChange: (value: string) => void
  onMicToggle: () => void
  onSend: () => void
}

export function VoiceOrderControls({ input, loading, recording, transcribing, voiceSupported, status, onInputChange, onMicToggle, onSend }: VoiceOrderControlsProps) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      onSend()
    }
  }

  let hint = status
  if (!hint && recording) hint = `Recording… tap stop when you are done (max ${MAX_CLIP_SECONDS}s)`
  if (!hint && transcribing) hint = 'Transcribing your order…'
  if (!hint && voiceSupported) hint = 'Tap the mic, speak your order, then tap stop'

  return (
    <div className="p-8 border-t border-gray-100 bg-white">
      <div className="max-w-4xl mx-auto flex gap-4 items-end">
        <textarea
          aria-label="Message the assistant"
          value={input}
          maxLength={MAX_USER_MESSAGE_CHARS}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Type your order, e.g. 2 Chickenjoy, 1 spicy"
          rows={1}
          disabled={loading}
          className="flex-1 w-full px-6 py-4 bg-gray-50 border-2 border-transparent rounded-[2rem] focus:outline-none focus:border-jollibee-red focus:bg-white transition-all text-lg text-gray-900 placeholder:text-gray-400 caret-jollibee-red resize-none no-scrollbar max-h-40 min-h-[60px]"
        />
        {voiceSupported && (
          <button
            type="button"
            onClick={onMicToggle}
            disabled={loading || transcribing}
            aria-label={recording ? 'Stop recording' : 'Start voice order'}
            className={`w-[60px] h-[60px] rounded-[2rem] flex items-center justify-center transition-all shadow-xl active:scale-90 disabled:opacity-30 ${
              recording ? 'bg-jollibee-yellow text-red-700' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            <span className="text-2xl">{recording ? '◼' : '🎤'}</span>
          </button>
        )}
        <button
          onClick={onSend}
          aria-label="Send"
          disabled={loading || !input.trim()}
          className="w-[60px] h-[60px] bg-jollibee-red text-white rounded-[2rem] flex items-center justify-center hover:bg-red-700 disabled:opacity-30 disabled:grayscale transition-all shadow-xl shadow-red-100 active:scale-90"
        >
          <span className="text-2xl font-bold">↑</span>
        </button>
      </div>
      <p className="min-h-[1.25rem] mt-3 px-1 text-xs font-bold uppercase tracking-[0.12em] text-gray-400">{hint}</p>
      <p className="text-center text-[10px] text-gray-400 uppercase tracking-[0.2em] mt-4 font-black">English · Tagalog · Taglish</p>
    </div>
  )
}
