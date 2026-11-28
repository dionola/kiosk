/**
 * Domain errors carry a stable machine-readable code. They are safe to show to
 * the AI model (as a tool error) and to API clients (as a 4xx body).
 */
export type DomainErrorCode =
  | 'ITEM_NOT_FOUND'
  | 'ITEM_UNAVAILABLE'
  | 'OPTION_GROUP_NOT_ALLOWED'
  | 'OPTION_NOT_FOUND'
  | 'REQUIRED_OPTION_MISSING'
  | 'TOO_MANY_OPTIONS'
  | 'INVALID_SPICY_SPLIT'
  | 'INVALID_QUANTITY'
  | 'LINE_NOT_FOUND'
  | 'CART_FULL'
  | 'CART_EMPTY'
  | 'CART_CONFLICT'
  | 'ORDER_CONFLICT'
  | 'RATE_LIMITED'
  | 'INVALID_INPUT'

export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message)
    this.name = 'DomainError'
  }

  toJSON() {
    return { code: this.code, message: this.message, ...(this.details ? { details: this.details } : {}) }
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError
}
