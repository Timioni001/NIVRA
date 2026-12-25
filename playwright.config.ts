import { defineConfig, devices } from "@playwright/test";

/** Runs the production build (npm run build first) with a database and a worker of its own on port 3100. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 3,
  reporter: "list",
  use: { baseURL: "http://localhost:3100", actionTimeout: 10_000, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /cluster/ },
    { name: "phone", use: { ...devices["Pixel 7"] }, testMatch: /site/ },
    // One machine is slow enough. These need VIRTAX_API and VIRTAX_API_KEY.
    ...(process.env.VIRTAX_API ? [{ name: "cluster", use: { ...devices["Desktop Chrome"] }, testMatch: /cluster/, timeout: 600_000 }] : []),
  ],
  webServer: { command: "tsx tests/e2e/serve.ts", url: "http://localhost:3100/api/v1/health", timeout: 60_000, gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 } },
});
