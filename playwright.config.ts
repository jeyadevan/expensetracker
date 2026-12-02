import { defineConfig, devices } from "@playwright/test";

const PORT = 3200;
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Pixel 7"],
    // locally, PW_CHANNEL=msedge (or chrome) avoids downloading a browser; CI installs chromium
    channel: process.env.PW_CHANNEL || undefined,
  },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/api/version`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { TURSO_DATABASE_URL: "file:e2e.db", AUTH_DEV_LOGIN: "1", NEXT_DIST_DIR: ".next-e2e" },
  },
});
