import { expect, test } from "@playwright/test";
import { paymentIntentSchema, stripeErrorSchema } from "../contracts/schemas.js";
import { resetStore, TEST_CARDS } from "../helpers/api.js";

test.describe("payment intents", () => {
  test.beforeEach(async ({ request }) => {
    await resetStore(request);
  });

  test("creates, confirms, and retrieves a succeeded PaymentIntent", async ({ request }) => {
    const created = await request.post("/v1/payment_intents", {
      data: { amount: 4200, currency: "usd", description: "Invoice 19" },
    });
    expect(created.status()).toBe(200);
    const intent = paymentIntentSchema.parse(await created.json());
    expect(intent.status).toBe("requires_payment_method");
    expect(intent.client_secret).toContain(intent.id);

    const confirmed = await request.post(`/v1/payment_intents/${intent.id}/confirm`, {
      data: { payment_method_data: { card: TEST_CARDS.visa } },
    });
    expect(confirmed.status()).toBe(200);
    const succeeded = paymentIntentSchema.parse(await confirmed.json());
    expect(succeeded.status).toBe("succeeded");
    expect(succeeded.amount_received).toBe(4200);
    expect(succeeded.latest_charge).toMatch(/^ch_/);

    const fetched = await request.get(`/v1/payment_intents/${intent.id}`);
    expect(paymentIntentSchema.parse(await fetched.json()).status).toBe("succeeded");
  });

  test("records last_payment_error when confirmation is declined", async ({ request }) => {
    const created = paymentIntentSchema.parse(
      await (
        await request.post("/v1/payment_intents", {
          data: { amount: 4200, currency: "usd" },
        })
      ).json(),
    );

    const confirmed = await request.post(`/v1/payment_intents/${created.id}/confirm`, {
      data: { payment_method_data: { card: TEST_CARDS.insufficientFunds } },
    });
    expect(confirmed.status()).toBe(402);
    stripeErrorSchema.parse(await confirmed.json());

    const fetched = paymentIntentSchema.parse(
      await (await request.get(`/v1/payment_intents/${created.id}`)).json(),
    );
    expect(fetched.status).toBe("requires_payment_method");
    expect(fetched.last_payment_error?.decline_code).toBe("insufficient_funds");
  });
});
