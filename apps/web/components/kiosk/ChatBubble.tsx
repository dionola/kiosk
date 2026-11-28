import { formatPeso } from '@kiosk/core'

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  /** Shown under an assistant reply that changed the cart. */
  cartSummary?: { itemCount: number; total: number }
}

function MessageText({ text }: { text: string }) {
  return (
    <div className="space-y-2 leading-relaxed">
      {text.split('\n').map((line, index) => {
        const clean = line.replace(/\*\*([^*]+)\*\*/g, '$1')
        const bullet = clean.match(/^\s*(?:[-•]|\d+[.)])\s+(.+)$/)
        if (!clean.trim()) return <div key={index} className="h-1" />
        if (bullet) {
          return (
            <div key={index} className="flex gap-2">
              <span>•</span>
              <span>{bullet[1]}</span>
            </div>
          )
        }
        return <p key={index}>{clean}</p>
      })}
    </div>
  )
}

export function ChatBubble({ message, onOpenCart }: { message: ChatMessage; onOpenCart?: () => void }) {
  const isUser = message.role === 'user'
  return (
    <div className={`flex gap-4 ${isUser ? 'flex-row-reverse' : 'flex-row'}`} data-testid={`chat-${message.role}`}>
      <div className={`w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center text-xl shadow-sm ${isUser ? 'bg-gray-100' : 'bg-red-50 text-jollibee-red'}`}>
        {isUser ? '👤' : '🐝'}
      </div>
      <div
        className={`max-w-[75%] px-6 py-4 rounded-3xl text-lg ${
          isUser ? 'bg-jollibee-red text-white rounded-tr-none shadow-lg shadow-red-100' : 'bg-gray-50 text-gray-800 rounded-tl-none border border-gray-100'
        }`}
      >
        <MessageText text={message.text} />
        {message.cartSummary && (
          <button
            onClick={onOpenCart}
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-black text-jollibee-red border border-red-100 shadow-sm hover:bg-red-50"
          >
            🛒 {message.cartSummary.itemCount} items · {formatPeso(message.cartSummary.total)}
          </button>
        )}
      </div>
    </div>
  )
}
