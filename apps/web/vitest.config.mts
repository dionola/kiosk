import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const here = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': here,
      // `server-only` throws outside the React server runtime; route tests run in plain Node.
      'server-only': path.join(here, 'test/server-only-stub.ts'),
    },
  },
  test: { environment: 'node', include: ['test/**/*.test.ts'] },
})
