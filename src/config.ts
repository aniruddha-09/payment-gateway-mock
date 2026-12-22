import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadDotEnv(): void {
  const path = resolve(process.cwd(), ".env");
  if (!existsSync(path)) {
    return;
  }

  for (const rawLine of readFileSync(path, "utf8").split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const separator = line.indexOf("=");
    if (separator === -1) {
      continue;
    }
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

function readBoolean(name: string, fallback: boolean): boolean {
  const value = process.env[name];
  if (value === undefined) {
    return fallback;
  }
  return value === "1" || value.toLowerCase() === "true";
}

export const config = {
  port: Number(process.env.PORT ?? 4242),
  nodeEnv: process.env.NODE_ENV ?? "development",
  secretKey: process.env.API_SECRET_KEY ?? "sk_test_mock_local_only",
  publishableKey: process.env.API_PUBLISHABLE_KEY ?? "pk_test_mock_local_only",
  webhookSecret: process.env.WEBHOOK_SECRET ?? "whsec_mock_local_only",
  allowTestHelpers: readBoolean("ALLOW_TEST_HELPERS", true),
  webhookTimeoutMs: Number(process.env.WEBHOOK_TIMEOUT_MS ?? 3000),
} as const;
