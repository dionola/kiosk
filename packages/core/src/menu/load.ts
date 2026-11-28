import menuJson from '../../data/menu.json'
import { Catalog } from './catalog'

let cached: Catalog | undefined

/**
 * The menu ships with the code as versioned data (see docs/adr/0003). It is
 * validated once per process and cached.
 */
export function loadCatalog(): Catalog {
  cached ??= Catalog.fromJson(menuJson)
  return cached
}
