import { getContainer } from '@/lib/server/container'
import { route } from '@/lib/server/http'
import { NextResponse } from 'next/server'

/** The menu is static per deploy, so the CDN can cache it and spare SSR invocations. */
export const GET = route(async () => {
  const { catalog } = getContainer()
  const menu = { ...catalog.menu, items: catalog.availableItems() }
  return NextResponse.json(menu, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=86400' } })
})
