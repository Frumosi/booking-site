import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

/** End-to-end tests run against a production build in demo mode (no database needed). */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    env: {
      DEMO_MODE: "true",
      ADMIN_PASSWORD: "e2e-test-password",
      AUTH_SECRET: "e2e-test-secret-at-least-32-characters",
      CRON_SECRET: "e2e-cron-secret",
    },
  },
});
