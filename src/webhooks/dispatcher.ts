import { config } from "../config.js";
import { createId, unixSeconds } from "../ids.js";
import { store } from "../store/memory-store.js";
import type { Charge, Customer, GatewayEvent, PaymentIntent, Refund } from "../types.js";
import { signPayload } from "./signature.js";

const API_VERSION = "2026-12-16.mock";

export async function emitEvent(options: {
  type: string;
  object: Charge | PaymentIntent | Refund | Customer;
  requestId?: string | null;
  idempotencyKey?: string | null;
}): Promise<GatewayEvent> {
  const event: GatewayEvent = {
    id: createId("evt"),
    object: "event",
    type: options.type,
    api_version: API_VERSION,
    created: unixSeconds(),
    livemode: false,
    pending_webhooks: 0,
    data: { object: options.object },
    request: {
      id: options.requestId ?? null,
      idempotency_key: options.idempotencyKey ?? null,
    },
    deliveries: [],
  };

  const endpoints = [...store.webhookEndpoints.values()].filter(
    (endpoint) =>
      endpoint.status === "enabled" &&
      (endpoint.enabled_events.includes("*") || endpoint.enabled_events.includes(event.type)),
  );

  event.pending_webhooks = endpoints.length;
  store.events.set(event.id, event);

  await Promise.all(endpoints.map((endpoint) => deliver(event, endpoint.id, endpoint.url)));
  event.pending_webhooks = event.deliveries.filter((delivery) => delivery.status !== "succeeded").length;
  store.events.set(event.id, event);
  return event;
}

async function deliver(event: GatewayEvent, endpointId: string, url: string): Promise<void> {
  const payload = JSON.stringify(serializeEvent(event));
  const signature = signPayload(payload, config.webhookSecret);
  let lastError: string | null = null;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "stripe-signature": signature,
          "user-agent": "PaymentGatewayMock/1.0",
        },
        body: payload,
        signal: AbortSignal.timeout(config.webhookTimeoutMs),
      });

      if (response.ok) {
        event.deliveries.push({
          endpoint_id: endpointId,
          url,
          status: "succeeded",
          attempts: attempt,
          last_error: null,
        });
        return;
      }
      lastError = `Endpoint responded with HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Webhook delivery failed";
    }
  }

  event.deliveries.push({
    endpoint_id: endpointId,
    url,
    status: "failed",
    attempts: 2,
    last_error: lastError,
  });
}

export function serializeEvent(event: GatewayEvent): Omit<GatewayEvent, "deliveries"> {
  const { deliveries: _deliveries, ...rest } = event;
  return rest;
}

export function listEvents(limit = 10): GatewayEvent[] {
  return [...store.events.values()]
    .sort((a, b) => b.created - a.created)
    .slice(0, limit);
}
