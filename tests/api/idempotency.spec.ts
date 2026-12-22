import { expect, test } from "@playwright/test";
import { chargeSchema, stripeErrorSchema } from "../contracts/schemas.js";
import { resetStore, TEST_CARDS } from "../helpers/api.js";

test.describe("idempotency", () => {
  test.beforeEach(async ({ request }) => {
    await resetStore(request);
  });

  test("replays the original charge for the same key and body", async ({ request }) => {
    const payload = {
      amount: 2500,
      currency: "usd",
      source: TEST_CARDS.visa,
    };
    const headers = { "Idempotency-Key": "charge-retry-1" };

    const first = await request.post("/v1/charges", { data: payload, headers });
    const second = await request.post("/v1/charges", { data: payload, headers });

    expect(first.status()).toBe(200);
    expect(second.status()).toBe(200);
    expect(second.headers()["idempotent-replayed"]).toBe("true");

    const firstCharge = chargeSchema.parse(await first.json());
    const secondCharge = chargeSchema.parse(await second.json());
    expect(secondCharge.id).toBe(firstCharge.id);

    const list = await request.get("/v1/charges");
    const body = await list.json();
    expect(body.data).toHaveLength(1);
  });

  test("rejects the same key with a different body", async ({ request }) => {
    const headers = { "Idempotency-Key": "charge-retry-2" };
    await request.post("/v1/charges", {
      headers,
      data: { amount: 2500, currency: "usd", source: TEST_CARDS.visa },
    });
    const conflict = await request.post("/v1/charges", {
      headers,
      data: { amount: 2600, currency: "usd", source: TEST_CARDS.visa },
    });
    expect(conflict.status()).toBe(400);
    const body = stripeErrorSchema.parse(await conflict.json());
    expect(body.error.type).toBe("idempotency_error");
  });
});
