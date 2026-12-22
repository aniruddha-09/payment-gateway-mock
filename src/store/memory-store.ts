import type {
  Charge,
  Customer,
  GatewayEvent,
  PaymentIntent,
  Refund,
  StoredCard,
  WebhookEndpoint,
} from "../types.js";

export interface IdempotencyRecord {
  fingerprint: string;
  status: "started" | "completed";
  statusCode?: number;
  body?: unknown;
  createdAt: number;
}

export class MemoryStore {
  customers = new Map<string, Customer>();
  cards = new Map<string, StoredCard>();
  charges = new Map<string, Charge>();
  refunds = new Map<string, Refund>();
  paymentIntents = new Map<string, PaymentIntent>();
  events = new Map<string, GatewayEvent>();
  webhookEndpoints = new Map<string, WebhookEndpoint>();
  idempotency = new Map<string, IdempotencyRecord>();

  reset(): void {
    this.customers.clear();
    this.cards.clear();
    this.charges.clear();
    this.refunds.clear();
    this.paymentIntents.clear();
    this.events.clear();
    this.webhookEndpoints.clear();
    this.idempotency.clear();
  }
}

export const store = new MemoryStore();
