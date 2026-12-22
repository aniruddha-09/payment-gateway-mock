import { expect, test } from "@playwright/test";
import { chargeSchema, refundSchema, stripeErrorSchema } from "../contracts/schemas.js";
import { createVisaCharge, resetStore } from "../helpers/api.js";

test.describe("refunds", () => {
  test.beforeEach(async ({ request }) => {
    await resetStore(request);
  });

  test("fully refunds a succeeded charge", async ({ request }) => {
    const charge = chargeSchema.parse(await (await createVisaCharge(request)).json());
    const response = await request.post("/v1/refunds", {
      data: { charge: charge.id, reason: "requested_by_customer" },
    });
    expect(response.status()).toBe(200);
    const refund = refundSchema.parse(await response.json());
    expect(refund.amount).toBe(charge.amount);
    expect(refund.charge).toBe(charge.id);

    const updated = chargeSchema.parse(await (await request.get(`/v1/charges/${charge.id}`)).json());
    expect(updated.refunded).toBe(true);
    expect(updated.amount_refunded).toBe(charge.amount);
  });

  test("supports a partial refund", async ({ request }) => {
    const charge = chargeSchema.parse(await (await createVisaCharge(request)).json());
    const response = await request.post("/v1/refunds", {
      data: { charge: charge.id, amount: 500 },
    });
    const refund = refundSchema.parse(await response.json());
    expect(refund.amount).toBe(500);

    const updated = chargeSchema.parse(await (await request.get(`/v1/charges/${charge.id}`)).json());
    expect(updated.refunded).toBe(false);
    expect(updated.amount_refunded).toBe(500);
  });

  test("rejects a refund larger than the remaining amount", async ({ request }) => {
    const charge = chargeSchema.parse(await (await createVisaCharge(request)).json());
    const response = await request.post("/v1/refunds", {
      data: { charge: charge.id, amount: charge.amount + 1 },
    });
    expect(response.status()).toBe(400);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.code).toBe("amount_too_large");
  });

  test("rejects refunding a failed charge", async ({ request }) => {
    const declined = await request.post("/v1/charges", {
      data: {
        amount: 2500,
        currency: "usd",
        source: { number: "4000000000000002", exp_month: 12, exp_year: 2034, cvc: "123" },
      },
    });
    const error = stripeErrorSchema.parse(await declined.json());
    const response = await request.post("/v1/refunds", {
      data: { charge: error.error.charge },
    });
    expect(response.status()).toBe(400);
    stripeErrorSchema.parse(await response.json());
  });
});
