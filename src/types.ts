export type Currency = "usd" | "inr" | "eur" | "gbp";

export type ChargeStatus = "succeeded" | "pending" | "failed";

export type PaymentIntentStatus =
  | "requires_payment_method"
  | "requires_confirmation"
  | "processing"
  | "succeeded"
  | "canceled";

export type RefundStatus = "succeeded" | "pending" | "failed" | "canceled";

export type CardBrand = "visa" | "mastercard" | "amex" | "discover" | "unknown";

export interface CardDetails {
  brand: CardBrand;
  last4: string;
  exp_month: number;
  exp_year: number;
  fingerprint: string;
  country: string;
  funding: "credit" | "debit" | "prepaid" | "unknown";
}

export interface Customer {
  id: string;
  object: "customer";
  email: string | null;
  name: string | null;
  description: string | null;
  metadata: Record<string, string>;
  default_source: string | null;
  created: number;
  livemode: false;
}

export interface StoredCard {
  id: string;
  customer: string;
  number_last4: string;
  brand: CardBrand;
  exp_month: number;
  exp_year: number;
  fingerprint: string;
  funding: CardDetails["funding"];
  country: string;
  /** Full PAN is never persisted. Test fixtures are re-derived from last4 + brand only when needed. */
  fixture_number: string;
}

export interface Charge {
  id: string;
  object: "charge";
  amount: number;
  amount_captured: number;
  amount_refunded: number;
  currency: Currency;
  customer: string | null;
  description: string | null;
  metadata: Record<string, string>;
  payment_intent: string | null;
  payment_method: string | null;
  payment_method_details: {
    type: "card";
    card: CardDetails;
  };
  status: ChargeStatus;
  paid: boolean;
  captured: boolean;
  refunded: boolean;
  disputed: false;
  failure_code: string | null;
  failure_message: string | null;
  outcome: {
    network_status: string;
    reason: string | null;
    risk_level: "normal";
    seller_message: string;
    type: "authorized" | "issuer_declined";
  };
  receipt_email: string | null;
  created: number;
  livemode: false;
}

export interface PaymentIntent {
  id: string;
  object: "payment_intent";
  amount: number;
  amount_received: number;
  currency: Currency;
  customer: string | null;
  description: string | null;
  metadata: Record<string, string>;
  status: PaymentIntentStatus;
  client_secret: string;
  latest_charge: string | null;
  payment_method: string | null;
  last_payment_error: {
    type: "card_error";
    code: string;
    decline_code?: string;
    message: string;
  } | null;
  created: number;
  livemode: false;
}

export interface Refund {
  id: string;
  object: "refund";
  amount: number;
  currency: Currency;
  charge: string;
  payment_intent: string | null;
  reason: "duplicate" | "fraudulent" | "requested_by_customer" | null;
  status: RefundStatus;
  metadata: Record<string, string>;
  created: number;
}

export interface WebhookEndpoint {
  id: string;
  object: "webhook_endpoint";
  url: string;
  enabled_events: string[];
  status: "enabled" | "disabled";
  created: number;
}

export interface EventDelivery {
  endpoint_id: string;
  url: string;
  status: "succeeded" | "failed";
  attempts: number;
  last_error: string | null;
}

export interface GatewayEvent {
  id: string;
  object: "event";
  type: string;
  api_version: string;
  created: number;
  livemode: false;
  pending_webhooks: number;
  data: {
    object: Charge | PaymentIntent | Refund | Customer;
  };
  request: {
    id: string | null;
    idempotency_key: string | null;
  };
  deliveries: EventDelivery[];
}

export interface ListResponse<T> {
  object: "list";
  url: string;
  has_more: boolean;
  data: T[];
}

export interface CardInput {
  number: string;
  exp_month: number;
  exp_year: number;
  cvc?: string;
}
