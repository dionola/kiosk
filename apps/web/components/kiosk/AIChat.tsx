'use client'

import type { Cart } from '@kiosk/core'
import { MAX_CLIP_SECONDS } from '@kiosk/core'
import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '@/lib/client/api'
import { toPcm16 } from '@/lib/client/pcm'
import type { ChatMessage } from './ChatBubble'
import { ChatMessages } from './ChatMessages'
import { VoiceOrderControls } from './VoiceOrderControls'

const WELCOME: ChatMessage = {
  role: 'assistant',
  text: "Kumusta! Hi! I'm your ordering assistant. Tell me what you'd like in English, Tagalog, or Taglish.",
}

const CART_TOOLS = new Set(['add_to_cart', 'update_cart_line', 'remove_from_cart', 'clear_cart'])

function friendlyError(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'AI_DISABLED' || error.code === 'VOICE_DISABLED') return 'The assistant is resting right now. Please order from the menu.'
    return error.message
  }
  return 'Sorry, something went wrong. Please try again.'
}

export default function AIChat({ onCartChange, onOpenCart }: { onCartChange: (cart: Cart) => void; onOpenCart: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [voiceSupported, setVoiceSupported] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setVoiceSupported(Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined')
    api
      .chatHistory()
      .then(({ turns }) => turns.length && setMessages([WELCOME, ...turns.map((t) => ({ role: t.role, text: t.text }))]))
      .catch(() => undefined)
    return () => {
      if (stopTimer.current) clearTimeout(stopTimer.current)
      recorderRef.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  const send = async (text: string) => {
    const message = text.trim()
    if (!message || loading) return
    setMessages((prev) => [...prev, { role: 'user', text: message }])
    setInput('')
    setStatus(null)
    setLoading(true)
    try {
      const result = await api.chat(message)
      const changed = result.toolCalls.some((c) => c.ok && CART_TOOLS.has(c.name))
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: result.reply, ...(changed ? { cartSummary: { itemCount: result.cart.itemCount, total: result.cart.total } } : {}) },
      ])
      onCartChange(result.cart)
    } catch (error) {
      setMessages((prev) => [...prev, { role: 'assistant', text: friendlyError(error) }])
    } finally {
      setLoading(false)
    }
  }

  const transcribe = async (blob: Blob) => {
    setTranscribing(true)
    try {
      const { text } = await api.transcribe(await toPcm16(blob))
      if (!text) {
        setStatus("I couldn't hear an order. Please try again.")
        return
      }
      await send(text)
    } catch (error) {
      setStatus(friendlyError(error))
    } finally {
      setTranscribing(false)
    }
  }

  const stopRecording = () => {
    if (stopTimer.current) clearTimeout(stopTimer.current)
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
    setRecording(false)
  }

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks: Blob[] = []
      const recorder = new MediaRecorder(stream)
      recorder.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data)
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        recorderRef.current = null
        void transcribe(new Blob(chunks, { type: recorder.mimeType }))
      }
      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
      setStatus(null)
      // Clips are capped server-side; stop slightly early so the clip always fits.
      stopTimer.current = setTimeout(stopRecording, (MAX_CLIP_SECONDS - 0.5) * 1000)
    } catch {
      setStatus('Microphone access was blocked. Please allow it, or type your order.')
    }
  }

  return (
    <div className="flex flex-col h-full bg-white">
      <ChatMessages messages={messages} loading={loading} endRef={endRef} onOpenCart={onOpenCart} />
      <VoiceOrderControls
        input={input}
        loading={loading}
        recording={recording}
        transcribing={transcribing}
        voiceSupported={voiceSupported}
        status={status}
        onInputChange={setInput}
        onMicToggle={() => (recording ? stopRecording() : void startRecording())}
        onSend={() => void send(input)}
      />
    </div>
  )
}
