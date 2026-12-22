import { invalidRequest } from "../errors.js";
import type { Currency } from "../types.js";

const SUPPORTED_CURRENCIES = new Set<Currency>(["usd", "inr", "eur", "gbp"]);

const ZERO_DECIMAL = new Set<string>([]);

export function parseCurrency(value: unknown): Currency {
  if (typeof value !== "string" || value.length !== 3) {
    throw invalidRequest("Invalid currency: must be a three-letter ISO code.", {
      param: "currency",
      code: "parameter_invalid_string",
    });
  }
  const currency = value.toLowerCase();
  if (!SUPPORTED_CURRENCIES.has(currency as Currency)) {
    throw invalidRequest(
      `Currency ${currency} is not supported by this mock. Use usd, inr, eur, or gbp.`,
      { param: "currency", code: "parameter_invalid_string" },
    );
  }
  return currency as Currency;
}

export function parseAmount(value: unknown, currency: Currency): number {
  const amount = typeof value === "string" ? Number(value) : value;
  if (typeof amount !== "number" || !Number.isInteger(amount)) {
    throw invalidRequest("Invalid integer: amount must be a positive integer in the smallest currency unit.", {
      param: "amount",
      code: "parameter_invalid_integer",
    });
  }
  if (amount <= 0) {
    throw invalidRequest("Amount must be greater than zero.", {
      param: "amount",
      code: "parameter_invalid_integer",
    });
  }
  if (amount > 99_999_999) {
    throw invalidRequest("Amount must be no more than 8 digits.", {
      param: "amount",
      code: "parameter_invalid_integer",
    });
  }

  const minimum = ZERO_DECIMAL.has(currency) ? 1 : 50;
  if (amount < minimum) {
    throw invalidRequest(
      `Amount must be at least ${minimum} ${currency} (smallest currency unit).`,
      { param: "amount", code: "amount_too_small" },
    );
  }
  return amount;
}

export function parseMetadata(value: unknown): Record<string, string> {
  if (value === undefined || value === null || value === "") {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw invalidRequest("Metadata must be a key-value map.", { param: "metadata" });
  }

  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > 50) {
    throw invalidRequest("Metadata may contain at most 50 keys.", { param: "metadata" });
  }

  const metadata: Record<string, string> = {};
  for (const [key, raw] of entries) {
    if (key.length > 40) {
      throw invalidRequest("Metadata keys must be 40 characters or fewer.", {
        param: `metadata[${key}]`,
      });
    }
    const serialized = raw === null || raw === undefined ? "" : String(raw);
    if (serialized.length > 500) {
      throw invalidRequest("Metadata values must be 500 characters or fewer.", {
        param: `metadata[${key}]`,
      });
    }
    metadata[key] = serialized;
  }
  return metadata;
}
