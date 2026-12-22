import { defineConfig } from "@playwright/test";

const port = Number(process.env.PORT ?? 4242);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/api",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],
  timeout: 30_000,
  use: {
    baseURL,
    extraHTTPHeaders: {
      Authorization: `Bearer ${process.env.API_SECRET_KEY ?? "sk_test_mock_local_only"}`,
      Accept: "application/json",
    },
  },
  webServer: {
    command: "npm run start",
    url: `${baseURL}/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: "test",
      ALLOW_TEST_HELPERS: "true",
      API_SECRET_KEY: process.env.API_SECRET_KEY ?? "sk_test_mock_local_only",
      API_PUBLISHABLE_KEY: process.env.API_PUBLISHABLE_KEY ?? "pk_test_mock_local_only",
      WEBHOOK_SECRET: process.env.WEBHOOK_SECRET ?? "whsec_mock_local_only",
    },
  },
});
