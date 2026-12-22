import type { APIRequestContext } from "@playwright/test";

export const TEST_CARDS = {
  visa: {
    number: "4242424242424242",
    exp_month: 12,
    exp_year: 2034,
    cvc: "123",
  },
  decline: {
    number: "4000000000000002",
    exp_month: 12,
    exp_year: 2034,
    cvc: "123",
  },
  insufficientFunds: {
    number: "4000000000009995",
    exp_month: 12,
    exp_year: 2034,
    cvc: "123",
  },
} as const;

export async function resetStore(request: APIRequestContext): Promise<void> {
  const response = await request.post("/v1/test_helpers/reset");
  if (!response.ok()) {
    throw new Error(`Failed to reset store: ${response.status()} ${await response.text()}`);
  }
}

export async function createVisaCharge(
  request: APIRequestContext,
  overrides: Record<string, unknown> = {},
) {
  return request.post("/v1/charges", {
    data: {
      amount: 2500,
      currency: "usd",
      source: TEST_CARDS.visa,
      description: "Contract test charge",
      ...overrides,
    },
  });
}
