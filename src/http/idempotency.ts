import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../errors.js";
import { store } from "../store/memory-store.js";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export function fingerprintRequest(req: Request): string {
  const canonical = stableStringify({
    method: req.method,
    path: req.path,
    body: req.body ?? {},
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export function idempotencyMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.method !== "POST") {
    next();
    return;
  }

  const key = req.header("idempotency-key")?.trim();
  if (!key) {
    next();
    return;
  }

  if (key.length > 255) {
    next(
      new ApiError({
        status: 400,
        type: "invalid_request_error",
        message: "Idempotency-Key must be 255 characters or fewer.",
        param: "Idempotency-Key",
      }),
    );
    return;
  }

  pruneExpired();

  const fingerprint = fingerprintRequest(req);
  const existing = store.idempotency.get(key);

  if (existing) {
    if (existing.fingerprint !== fingerprint) {
      next(
        new ApiError({
          status: 400,
          type: "idempotency_error",
          message:
            "Keys for idempotent requests can only be used with the same parameters they were first used with.",
        }),
      );
      return;
    }

    if (existing.status === "started") {
      next(
        new ApiError({
          status: 409,
          type: "idempotency_error",
          message: "A request with this Idempotency-Key is already in progress.",
        }),
      );
      return;
    }

    res.setHeader("Idempotent-Replayed", "true");
    res.status(existing.statusCode ?? 200).json(existing.body);
    return;
  }

  store.idempotency.set(key, {
    fingerprint,
    status: "started",
    createdAt: Date.now(),
  });

  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    store.idempotency.set(key, {
      fingerprint,
      status: "completed",
      statusCode: res.statusCode,
      body,
      createdAt: Date.now(),
    });
    return originalJson(body);
  }) as Response["json"];

  res.on("finish", () => {
    const record = store.idempotency.get(key);
    if (record?.status === "started") {
      store.idempotency.delete(key);
    }
  });

  next();
}

function pruneExpired(): void {
  const cutoff = Date.now() - IDEMPOTENCY_TTL_MS;
  for (const [key, record] of store.idempotency.entries()) {
    if (record.createdAt < cutoff) {
      store.idempotency.delete(key);
    }
  }
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries
    .map(([key, nested]) => `${JSON.stringify(key)}:${stableStringify(nested)}`)
    .join(",")}}`;
}
