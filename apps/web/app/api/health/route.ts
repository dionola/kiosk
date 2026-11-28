import { getContainer } from '@/lib/server/container'
import { json, route } from '@/lib/server/http'

export const GET = route(async () => {
  const { catalog, config, agent, transcriber } = getContainer()
  return json({
    ok: true,
    menuVersion: catalog.version,
    store: config.KIOSK_STORE,
    tools: config.KIOSK_TOOL_EXECUTOR,
    ai: Boolean(agent),
    voice: Boolean(transcriber),
  })
})
