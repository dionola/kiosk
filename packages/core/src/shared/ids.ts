const SESSION_ID = /^[A-Za-z0-9_-]{16,64}$/

/** Session ids are opaque, client-generated random tokens (crypto.randomUUID). */
export function isValidSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID.test(value)
}

export function newId(): string {
  return globalThis.crypto.randomUUID()
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
