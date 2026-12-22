import { createHmac, timingSafeEqual } from "node:crypto";

export class SignatureVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SignatureVerificationError";
  }
}

export function signPayload(
  payload: string,
  secret: string,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  const digest = hmac(secret, `${timestamp}.${payload}`);
  return `t=${timestamp},v1=${digest}`;
}

export function constructEvent<T = unknown>(
  payload: string,
  header: string | undefined,
  secret: string,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000),
): T {
  if (!header) {
    throw new SignatureVerificationError("Missing Stripe-Signature header.");
  }

  const parsed = parseSignatureHeader(header);
  if (parsed.timestamp === undefined || parsed.signatures.length === 0) {
    throw new SignatureVerificationError(
      "Unable to extract timestamp and signatures from Stripe-Signature header.",
    );
  }

  if (Math.abs(nowSeconds - parsed.timestamp) > toleranceSeconds) {
    throw new SignatureVerificationError(
      "Timestamp outside the tolerance zone. The webhook may have been replayed.",
    );
  }

  const expected = hmac(secret, `${parsed.timestamp}.${payload}`);
  const matched = parsed.signatures.some((candidate) => safeEqual(candidate, expected));
  if (!matched) {
    throw new SignatureVerificationError(
      "No signatures found matching the expected signature for payload.",
    );
  }

  try {
    return JSON.parse(payload) as T;
  } catch {
    throw new SignatureVerificationError("Webhook payload is not valid JSON.");
  }
}

function parseSignatureHeader(header: string): {
  timestamp?: number;
  signatures: string[];
} {
  const signatures: string[] = [];
  let timestamp: number | undefined;

  for (const item of header.split(",")) {
    const separator = item.indexOf("=");
    if (separator === -1) {
      continue;
    }
    const key = item.slice(0, separator).trim();
    const value = item.slice(separator + 1).trim();
    if (key === "t") {
      const parsed = Number(value);
      if (Number.isInteger(parsed)) {
        timestamp = parsed;
      }
    } else if (key === "v1") {
      signatures.push(value);
    }
  }

  return { timestamp, signatures };
}

function hmac(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}
