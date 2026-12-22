import { expect, test } from "@playwright/test";
import { constructEvent, SignatureVerificationError } from "../../src/webhooks/signature.js";
import { eventSchema, webhookEndpointSchema } from "../contracts/schemas.js";
import { createVisaCharge, resetStore } from "../helpers/api.js";
import { startWebhookReceiver } from "../helpers/webhook-receiver.js";

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? "whsec_mock_local_only";

test.describe("webhooks", () => {
  test.beforeEach(async ({ request }) => {
    await resetStore(request);
  });

  test("delivers a signed charge.succeeded event that a merchant can verify", async ({
    request,
  }) => {
    const receiver = await startWebhookReceiver();
    try {
      const endpointResponse = await request.post("/v1/webhook_endpoints", {
        data: { url: receiver.url, enabled_events: ["charge.succeeded"] },
      });
      expect(endpointResponse.status()).toBe(200);
      webhookEndpointSchema.parse(await endpointResponse.json());

      const chargeResponse = await createVisaCharge(request);
      expect(chargeResponse.status()).toBe(200);

      await expect.poll(() => receiver.received.length).toBeGreaterThan(0);
      const delivery = receiver.received[0]!;
      const signature = delivery.headers["stripe-signature"];
      expect(typeof signature).toBe("string");

      const event = constructEvent<{ type: string; data: { object: { object: string } } }>(
        delivery.rawBody,
        String(signature),
        WEBHOOK_SECRET,
      );
      expect(event.type).toBe("charge.succeeded");
      expect(event.data.object.object).toBe("charge");

      const listed = await request.get("/v1/events");
      const events = await listed.json();
      const succeeded = events.data.find((item: { type: string }) => item.type === "charge.succeeded");
      eventSchema.parse(succeeded);
    } finally {
      await receiver.close();
    }
  });

  test("emits payment_intent.succeeded after confirmation", async ({ request }) => {
    const receiver = await startWebhookReceiver();
    try {
      await request.post("/v1/webhook_endpoints", {
        data: { url: receiver.url, enabled_events: ["payment_intent.succeeded"] },
      });

      const intent = await (
        await request.post("/v1/payment_intents", {
          data: { amount: 1999, currency: "usd" },
        })
      ).json();
      await request.post(`/v1/payment_intents/${intent.id}/confirm`, {
        data: {
          payment_method_data: {
            card: { number: "4242424242424242", exp_month: 12, exp_year: 2034, cvc: "123" },
          },
        },
      });

      await expect
        .poll(() => receiver.received.some((item) => (item.json as { type?: string }).type === "payment_intent.succeeded"))
        .toBe(true);

      const delivery = receiver.received.find(
        (item) => (item.json as { type?: string }).type === "payment_intent.succeeded",
      )!;
      constructEvent(delivery.rawBody, String(delivery.headers["stripe-signature"]), WEBHOOK_SECRET);
    } finally {
      await receiver.close();
    }
  });

  test("rejects a forged signature", async ({ request }) => {
    const receiver = await startWebhookReceiver();
    try {
      await request.post("/v1/webhook_endpoints", {
        data: { url: receiver.url, enabled_events: ["*"] },
      });
      await createVisaCharge(request);
      await expect.poll(() => receiver.received.length).toBeGreaterThan(0);

      const delivery = receiver.received[0]!;
      expect(() =>
        constructEvent(delivery.rawBody, "t=1,v1=deadbeef", WEBHOOK_SECRET),
      ).toThrow(SignatureVerificationError);
    } finally {
      await receiver.close();
    }
  });

  test("emits charge.failed when a card is declined", async ({ request }) => {
    const receiver = await startWebhookReceiver();
    try {
      await request.post("/v1/webhook_endpoints", {
        data: { url: receiver.url, enabled_events: ["charge.failed"] },
      });
      const declined = await request.post("/v1/charges", {
        data: {
          amount: 2500,
          currency: "usd",
          source: { number: "4000000000000002", exp_month: 12, exp_year: 2034, cvc: "123" },
        },
      });
      expect(declined.status()).toBe(402);
      await expect.poll(() => receiver.received.length).toBeGreaterThan(0);
      expect((receiver.received[0]!.json as { type: string }).type).toBe("charge.failed");
    } finally {
      await receiver.close();
    }
  });
});
