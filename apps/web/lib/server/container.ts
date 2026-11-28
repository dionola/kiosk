import 'server-only'
import type { Container } from '@kiosk/core/server'
import { createContainer, readConfig } from '@kiosk/core/server'

const globalForKiosk = globalThis as unknown as { kioskContainer?: Container }

/**
 * One container per server process. Cached on globalThis so the in-memory
 * store survives hot reloads in `next dev`.
 */
export function getContainer(): Container {
  globalForKiosk.kioskContainer ??= createContainer(readConfig())
  return globalForKiosk.kioskContainer
}

/** Test hook: route tests inject a container with fakes. */
export function setContainer(container: Container | undefined) {
  globalForKiosk.kioskContainer = container
}
