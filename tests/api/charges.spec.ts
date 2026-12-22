import { expect, test } from "@playwright/test";
import { chargeSchema, stripeErrorSchema } from "../contracts/schemas.js";
import { createVisaCharge, resetStore, TEST_CARDS } from "../helpers/api.js";

test.describe("charges", () => {
  test.beforeEach(async ({ request }) => {
    await resetStore(request);
  });

  test("creates a succeeded charge for the Visa test card", async ({ request }) => {
    const response = await createVisaCharge(request);
    expect(response.status()).toBe(200);
    expect(response.headers()["request-id"]).toMatch(/^req_/);

    const charge = chargeSchema.parse(await response.json());
    expect(charge.status).toBe("succeeded");
    expect(charge.paid).toBe(true);
    expect(charge.payment_method_details.card.last4).toBe("4242");
    expect(charge.amount).toBe(2500);

    const fetched = await request.get(`/v1/charges/${charge.id}`);
    expect(chargeSchema.parse(await fetched.json()).id).toBe(charge.id);
  });

  test("accepts application/x-www-form-urlencoded bodies", async ({ request }) => {
    const response = await request.post("/v1/charges", {
      headers: { "content-type": "application/x-www-form-urlencoded" },
      form: {
        amount: "1800",
        currency: "inr",
        "source[number]": TEST_CARDS.visa.number,
        "source[exp_month]": "12",
        "source[exp_year]": "2034",
        "source[cvc]": "123",
      },
    });
    expect(response.status()).toBe(200);
    const charge = chargeSchema.parse(await response.json());
    expect(charge.currency).toBe("inr");
    expect(charge.amount).toBe(1800);
  });

  test("charges a customer default source", async ({ request }) => {
    const customerResponse = await request.post("/v1/customers", {
      data: { email: "saved@bank.example", source: TEST_CARDS.visa },
    });
    const customer = await customerResponse.json();

    const response = await request.post("/v1/charges", {
      data: { amount: 3200, currency: "usd", customer: customer.id },
    });
    expect(response.status()).toBe(200);
    const charge = chargeSchema.parse(await response.json());
    expect(charge.customer).toBe(customer.id);
  });

  test("returns card_declined for the generic decline fixture", async ({ request }) => {
    const response = await request.post("/v1/charges", {
      data: { amount: 2500, currency: "usd", source: TEST_CARDS.decline },
    });
    expect(response.status()).toBe(402);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.type).toBe("card_error");
    expect(body.error.code).toBe("card_declined");
    expect(body.error.decline_code).toBe("generic_decline");
    expect(body.error.charge).toMatch(/^ch_/);

    const failed = await request.get(`/v1/charges/${body.error.charge}`);
    const charge = chargeSchema.parse(await failed.json());
    expect(charge.status).toBe("failed");
  });

  test("returns insufficient_funds for the 9995 fixture", async ({ request }) => {
    const response = await request.post("/v1/charges", {
      data: { amount: 2500, currency: "usd", source: TEST_CARDS.insufficientFunds },
    });
    expect(response.status()).toBe(402);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.decline_code).toBe("insufficient_funds");
  });

  test("rejects a missing amount", async ({ request }) => {
    const response = await request.post("/v1/charges", {
      data: { currency: "usd", source: TEST_CARDS.visa },
    });
    expect(response.status()).toBe(400);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.param).toBe("amount");
  });

  test("rejects an amount below the currency minimum", async ({ request }) => {
    const response = await request.post("/v1/charges", {
      data: { amount: 10, currency: "usd", source: TEST_CARDS.visa },
    });
    expect(response.status()).toBe(400);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.code).toBe("amount_too_small");
  });

  test("returns 404 for an unknown charge", async ({ request }) => {
    const response = await request.get("/v1/charges/ch_missing");
    expect(response.status()).toBe(404);
    stripeErrorSchema.parse(await response.json());
  });

  test("rejects a malformed JSON body", async ({ request }) => {
    const response = await request.post("/v1/charges", {
      headers: { "content-type": "application/json" },
      data: "{not-json",
    });
    expect(response.status()).toBe(400);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.code).toBe("invalid_json");
  });
});
