/**
 * Browser-safe exports: types, schemas and pure helpers only. No AWS SDKs and
 * no bundled menu data, so this entry point can be imported by client components.
 */
export * from './shared/money'
export * from './shared/errors'
export { isValidSessionId } from './shared/ids'
export * from './menu/schema'
export { Catalog } from './menu/catalog'
export * from './cart/schema'
export { resolveLine, priceLine, priceCart } from './cart/operations'
export * from './orders/schema'
export { MAX_USER_MESSAGE_CHARS } from './ai/conversation'
export { MAX_CLIP_SECONDS, PCM_SAMPLE_RATE } from './voice/transcribe'
