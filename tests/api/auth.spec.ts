import { expect, test } from "@playwright/test";
import { stripeErrorSchema } from "../contracts/schemas.js";
import { resetStore } from "../helpers/api.js";

test.describe("authentication", () => {
  test.beforeEach(async ({ request }) => {
    await resetStore(request);
  });

  test("rejects a missing API key", async ({ request }) => {
    const response = await request.post("/v1/customers", {
      headers: { Authorization: "" },
      data: { email: "buyer@example.com" },
    });
    expect(response.status()).toBe(401);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.type).toBe("invalid_request_error");
  });

  test("rejects an unknown secret key", async ({ request }) => {
    const response = await request.get("/v1/charges/ch_missing", {
      headers: { Authorization: "Bearer sk_test_not_the_configured_key" },
    });
    expect(response.status()).toBe(401);
    stripeErrorSchema.parse(await response.json());
  });

  test("rejects live-mode keys", async ({ request }) => {
    const response = await request.get("/v1/customers", {
      headers: { Authorization: "Bearer sk_live_this_must_fail" },
    });
    expect(response.status()).toBe(401);
  });

  test("rejects publishable keys on secret endpoints", async ({ request }) => {
    const response = await request.post("/v1/charges", {
      headers: { Authorization: "Bearer pk_test_mock_local_only" },
      data: { amount: 2000, currency: "usd", source: "tok_visa" },
    });
    expect(response.status()).toBe(403);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.message).toMatch(/publishable API key/);
  });

  test("accepts HTTP Basic auth with the secret key as username", async ({ request }) => {
    const token = Buffer.from("sk_test_mock_local_only:").toString("base64");
    const response = await request.get("/v1/customers", {
      headers: { Authorization: `Basic ${token}` },
    });
    expect(response.status()).toBe(200);
  });
});
