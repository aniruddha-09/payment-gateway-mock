import { createHash } from "node:crypto";
import { cardError, invalidRequest } from "../errors.js";
import type { CardBrand, CardDetails, CardInput } from "../types.js";

export interface CardOutcome {
  ok: boolean;
  code?: string;
  declineCode?: string;
  message?: string;
}

interface TestCardFixture {
  brand: CardBrand;
  funding: CardDetails["funding"];
  country: string;
  outcome: CardOutcome;
}

const SUCCESS: CardOutcome = { ok: true };

const TEST_CARDS: Record<string, TestCardFixture> = {
  "4242424242424242": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: SUCCESS,
  },
  "4000056655665556": {
    brand: "visa",
    funding: "debit",
    country: "US",
    outcome: SUCCESS,
  },
  "5555555555554444": {
    brand: "mastercard",
    funding: "credit",
    country: "US",
    outcome: SUCCESS,
  },
  "378282246310005": {
    brand: "amex",
    funding: "credit",
    country: "US",
    outcome: SUCCESS,
  },
  "6011111111111117": {
    brand: "discover",
    funding: "credit",
    country: "US",
    outcome: SUCCESS,
  },
  "4000000000000002": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "card_declined",
      declineCode: "generic_decline",
      message: "Your card was declined.",
    },
  },
  "4000000000009995": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "card_declined",
      declineCode: "insufficient_funds",
      message: "Your card has insufficient funds.",
    },
  },
  "4000000000009987": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "card_declined",
      declineCode: "lost_card",
      message: "Your card was declined.",
    },
  },
  "4000000000009979": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "card_declined",
      declineCode: "stolen_card",
      message: "Your card was declined.",
    },
  },
  "4000000000000069": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "expired_card",
      message: "Your card has expired.",
    },
  },
  "4000000000000127": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "incorrect_cvc",
      message: "Your card's security code is incorrect.",
    },
  },
  "4000000000000119": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "processing_error",
      message: "An error occurred while processing your card. Try again in a little bit.",
    },
  },
  "4000000000006975": {
    brand: "visa",
    funding: "credit",
    country: "US",
    outcome: {
      ok: false,
      code: "card_declined",
      declineCode: "card_velocity_exceeded",
      message: "Your card was declined.",
    },
  },
};

const TOKEN_TO_PAN: Record<string, string> = {
  tok_visa: "4242424242424242",
  tok_visa_debit: "4000056655665556",
  tok_mastercard: "5555555555554444",
  tok_amex: "378282246310005",
  tok_discover: "6011111111111117",
  tok_chargeDeclined: "4000000000000002",
  tok_chargeDeclinedInsufficientFunds: "4000000000009995",
  tok_chargeDeclinedLostCard: "4000000000009987",
  tok_chargeDeclinedStolenCard: "4000000000009979",
  tok_chargeDeclinedExpiredCard: "4000000000000069",
  tok_chargeDeclinedIncorrectCvc: "4000000000000127",
  tok_chargeDeclinedProcessingError: "4000000000000119",
};

export function normalizePan(number: string): string {
  return number.replace(/[\s-]/g, "");
}

export function luhnValid(pan: string): boolean {
  if (!/^\d{12,19}$/.test(pan)) {
    return false;
  }

  let sum = 0;
  let alternate = false;
  for (let i = pan.length - 1; i >= 0; i -= 1) {
    let digit = Number(pan[i]);
    if (alternate) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

export function detectBrand(pan: string): CardBrand {
  if (pan.startsWith("4")) return "visa";
  if (/^5[1-5]/.test(pan) || /^2[2-7]/.test(pan)) return "mastercard";
  if (pan.startsWith("34") || pan.startsWith("37")) return "amex";
  if (pan.startsWith("6011") || pan.startsWith("65")) return "discover";
  return "unknown";
}

export function fingerprintFor(pan: string): string {
  return createHash("sha256").update(pan).digest("hex").slice(0, 16);
}

export function resolveToken(token: string): CardInput {
  const pan = TOKEN_TO_PAN[token];
  if (!pan) {
    throw invalidRequest(`No such token: ${token}`, {
      code: "resource_missing",
      param: "source",
    });
  }
  return {
    number: pan,
    exp_month: 12,
    exp_year: 2034,
    cvc: pan.startsWith("37") ? "1234" : "123",
  };
}

export function parseCardInput(raw: unknown, paramPrefix = "source"): CardInput {
  if (typeof raw === "string") {
    return resolveToken(raw);
  }

  if (!raw || typeof raw !== "object") {
    throw invalidRequest("Missing required param: source.", { param: paramPrefix });
  }

  const card = raw as Record<string, unknown>;
  const nested =
    card.card && typeof card.card === "object"
      ? (card.card as Record<string, unknown>)
      : card;

  const number = nested.number;
  const expMonth = nested.exp_month;
  const expYear = nested.exp_year;
  const cvc = nested.cvc;

  if (typeof number !== "string" && typeof number !== "number") {
    throw invalidRequest("Missing required param: card number.", {
      param: `${paramPrefix}[number]`,
    });
  }

  const pan = normalizePan(String(number));
  if (!luhnValid(pan)) {
    throw cardError({
      message: "Your card number is incorrect.",
      code: "incorrect_number",
    });
  }

  const month = Number(expMonth);
  const year = Number(expYear);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw invalidRequest("Invalid expiration month.", {
      param: `${paramPrefix}[exp_month]`,
      code: "invalid_expiry_month",
    });
  }
  if (!Number.isInteger(year) || year < 2024) {
    throw invalidRequest("Invalid expiration year.", {
      param: `${paramPrefix}[exp_year]`,
      code: "invalid_expiry_year",
    });
  }

  return {
    number: pan,
    exp_month: month,
    exp_year: year,
    cvc: cvc === undefined ? undefined : String(cvc),
  };
}

export function evaluateCard(card: CardInput, now = new Date()): CardOutcome {
  const fixture = TEST_CARDS[card.number];
  if (fixture) {
    return fixture.outcome;
  }

  const expiry = new Date(card.exp_year, card.exp_month, 0, 23, 59, 59);
  if (expiry < now) {
    return {
      ok: false,
      code: "expired_card",
      message: "Your card has expired.",
    };
  }

  return SUCCESS;
}

export function describeCard(card: CardInput): CardDetails {
  const fixture = TEST_CARDS[card.number];
  return {
    brand: fixture?.brand ?? detectBrand(card.number),
    last4: card.number.slice(-4),
    exp_month: card.exp_month,
    exp_year: card.exp_year,
    fingerprint: fingerprintFor(card.number),
    country: fixture?.country ?? "US",
    funding: fixture?.funding ?? "credit",
  };
}

export function isDeclineFixture(pan: string): boolean {
  const fixture = TEST_CARDS[pan];
  return Boolean(fixture && !fixture.outcome.ok);
}

export const TEST_CARD_NUMBERS = {
  visaSuccess: "4242424242424242",
  genericDecline: "4000000000000002",
  insufficientFunds: "4000000000009995",
  expiredCard: "4000000000000069",
  incorrectCvc: "4000000000000127",
  processingError: "4000000000000119",
} as const;
