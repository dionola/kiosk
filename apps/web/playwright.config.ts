import { defineConfig, devices } from '@playwright/test'

const PORT = 3100

/** Runs against a production build with in-memory storage and AI/voice off (no AWS needed). */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off' },
  projects: [{ name: 'kiosk', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 1024 } } }],
  webServer: {
    command: `pnpm exec next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    env: { KIOSK_STORE: 'memory', KIOSK_AI: 'disabled', KIOSK_VOICE: 'disabled' },
  },
})
