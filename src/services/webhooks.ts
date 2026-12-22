import { invalidRequest } from "../errors.js";
import { createId, unixSeconds } from "../ids.js";
import { store } from "../store/memory-store.js";
import type { GatewayEvent, ListResponse, WebhookEndpoint } from "../types.js";
import { serializeEvent } from "../webhooks/dispatcher.js";

export function createWebhookEndpoint(body: Record<string, unknown>): WebhookEndpoint {
  if (typeof body.url !== "string" || body.url.length === 0) {
    throw invalidRequest("Missing required param: url.", { param: "url" });
  }

  let parsed: URL;
  try {
    parsed = new URL(body.url);
  } catch {
    throw invalidRequest("Invalid URL.", { param: "url" });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw invalidRequest("Webhook URL must use http or https.", { param: "url" });
  }

  const enabledEvents = parseEnabledEvents(body.enabled_events);
  const endpoint: WebhookEndpoint = {
    id: createId("we"),
    object: "webhook_endpoint",
    url: parsed.toString(),
    enabled_events: enabledEvents,
    status: "enabled",
    created: unixSeconds(),
  };
  store.webhookEndpoints.set(endpoint.id, endpoint);
  return endpoint;
}

export function listWebhookEndpoints(): ListResponse<WebhookEndpoint> {
  const data = [...store.webhookEndpoints.values()].sort((a, b) => b.created - a.created);
  return {
    object: "list",
    url: "/v1/webhook_endpoints",
    has_more: false,
    data,
  };
}

export function retrieveEvent(id: string): Omit<GatewayEvent, "deliveries"> & {
  deliveries: GatewayEvent["deliveries"];
} {
  const event = store.events.get(id);
  if (!event) {
    throw invalidRequest(`No such event: ${id}`, {
      code: "resource_missing",
      param: "id",
      status: 404,
    });
  }
  return event;
}

export function listGatewayEvents(limit = 10): ListResponse<ReturnType<typeof serializeEvent>> {
  const data = [...store.events.values()]
    .sort((a, b) => b.created - a.created)
    .slice(0, Math.min(Math.max(Number(limit) || 10, 1), 100))
    .map((event) => serializeEvent(event));
  return {
    object: "list",
    url: "/v1/events",
    has_more: store.events.size > data.length,
    data,
  };
}

function parseEnabledEvents(value: unknown): string[] {
  if (value === undefined || value === null || value === "") {
    return ["*"];
  }
  if (typeof value === "string") {
    return [value];
  }
  if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
    return value.length > 0 ? value : ["*"];
  }
  throw invalidRequest("enabled_events must be an array of event names.", {
    param: "enabled_events",
  });
}
