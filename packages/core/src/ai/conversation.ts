/** Conversation history is text-only; the cart is re-sent as fresh context every turn. */
export interface ConversationTurn {
  role: 'user' | 'assistant'
  text: string
  at: string
}

export const MAX_USER_MESSAGE_CHARS = 500
export const HISTORY_TURNS = 12
