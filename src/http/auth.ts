import type { NextFunction, Request, Response } from "express";
import { config } from "../config.js";
import { authenticationError, invalidRequest } from "../errors.js";

export type ApiKeyKind = "secret" | "publishable";

declare module "express-serve-static-core" {
  interface Request {
    requestId: string;
    apiKeyKind?: ApiKeyKind;
  }
}

function extractApiKey(req: Request): string | null {
  const header = req.header("authorization");
  if (!header) {
    return null;
  }

  if (header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim() || null;
  }

  if (header.startsWith("Basic ")) {
    const decoded = Buffer.from(header.slice("Basic ".length), "base64").toString("utf8");
    const [username] = decoded.split(":");
    return username?.trim() || null;
  }

  return null;
}

export function requireApiKey(req: Request, _res: Response, next: NextFunction): void {
  const apiKey = extractApiKey(req);
  if (!apiKey) {
    next(
      authenticationError(
        "You did not provide an API key. Provide your key as a Bearer token or with HTTP Basic auth.",
      ),
    );
    return;
  }

  if (apiKey.startsWith("sk_live_") || apiKey.startsWith("pk_live_")) {
    next(
      authenticationError(
        "This mock only accepts test-mode keys that start with sk_test_ or pk_test_.",
      ),
    );
    return;
  }

  if (apiKey === config.secretKey || apiKey.startsWith("sk_test_")) {
    if (apiKey !== config.secretKey) {
      next(authenticationError(`Invalid API Key provided: ${redactKey(apiKey)}`));
      return;
    }
    req.apiKeyKind = "secret";
    next();
    return;
  }

  if (apiKey === config.publishableKey || apiKey.startsWith("pk_test_")) {
    if (apiKey !== config.publishableKey) {
      next(authenticationError(`Invalid API Key provided: ${redactKey(apiKey)}`));
      return;
    }
    req.apiKeyKind = "publishable";
    next();
    return;
  }

  next(authenticationError(`Invalid API Key provided: ${redactKey(apiKey)}`));
}

export function requireSecretKey(req: Request, _res: Response, next: NextFunction): void {
  if (req.apiKeyKind === "publishable") {
    next(
      invalidRequest(
        "This API call cannot be made with a publishable API key. Please use a secret API key.",
        { status: 403 },
      ),
    );
    return;
  }
  next();
}

function redactKey(apiKey: string): string {
  if (apiKey.length <= 8) {
    return `${apiKey.slice(0, 2)}***`;
  }
  return `${apiKey.slice(0, 7)}...${apiKey.slice(-4)}`;
}
