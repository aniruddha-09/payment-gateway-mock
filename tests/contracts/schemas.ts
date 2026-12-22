import { z } from "zod";

export const stripeErrorSchema = z.object({
  error: z.object({
    type: z.enum(["api_error", "card_error", "idempotency_error", "invalid_request_error"]),
    message: z.string().min(1),
    code: z.string().optional(),
    decline_code: z.string().optional(),
    param: z.string().optional(),
    charge: z.string().optional(),
    payment_intent: z.string().optional(),
  }),
});

const cardDetailsSchema = z.object({
  brand: z.enum(["visa", "mastercard", "amex", "discover", "unknown"]),
  last4: z.string().regex(/^\d{4}$/),
  exp_month: z.number().int().min(1).max(12),
  exp_year: z.number().int(),
  fingerprint: z.string().min(8),
  country: z.string().min(2),
  funding: z.enum(["credit", "debit", "prepaid", "unknown"]),
});

export const chargeSchema = z.object({
  id: z.string().regex(/^ch_/),
  object: z.literal("charge"),
  amount: z.number().int().positive(),
  amount_captured: z.number().int().nonnegative(),
  amount_refunded: z.number().int().nonnegative(),
  currency: z.enum(["usd", "inr", "eur", "gbp"]),
  customer: z.string().nullable(),
  description: z.string().nullable(),
  metadata: z.record(z.string(), z.string()),
  payment_intent: z.string().nullable(),
  payment_method: z.string().nullable(),
  payment_method_details: z.object({
    type: z.literal("card"),
    card: cardDetailsSchema,
  }),
  status: z.enum(["succeeded", "pending", "failed"]),
  paid: z.boolean(),
  captured: z.boolean(),
  refunded: z.boolean(),
  disputed: z.literal(false),
  failure_code: z.string().nullable(),
  failure_message: z.string().nullable(),
  outcome: z.object({
    network_status: z.string(),
    reason: z.string().nullable(),
    risk_level: z.literal("normal"),
    seller_message: z.string(),
    type: z.enum(["authorized", "issuer_declined"]),
  }),
  receipt_email: z.string().nullable(),
  created: z.number().int().positive(),
  livemode: z.literal(false),
});

export const customerSchema = z.object({
  id: z.string().regex(/^cus_/),
  object: z.literal("customer"),
  email: z.string().nullable(),
  name: z.string().nullable(),
  description: z.string().nullable(),
  metadata: z.record(z.string(), z.string()),
  default_source: z.string().nullable(),
  created: z.number().int().positive(),
  livemode: z.literal(false),
});

export const refundSchema = z.object({
  id: z.string().regex(/^re_/),
  object: z.literal("refund"),
  amount: z.number().int().positive(),
  currency: z.enum(["usd", "inr", "eur", "gbp"]),
  charge: z.string().regex(/^ch_/),
  payment_intent: z.string().nullable(),
  reason: z.enum(["duplicate", "fraudulent", "requested_by_customer"]).nullable(),
  status: z.enum(["succeeded", "pending", "failed", "canceled"]),
  metadata: z.record(z.string(), z.string()),
  created: z.number().int().positive(),
});

export const paymentIntentSchema = z.object({
  id: z.string().regex(/^pi_/),
  object: z.literal("payment_intent"),
  amount: z.number().int().positive(),
  amount_received: z.number().int().nonnegative(),
  currency: z.enum(["usd", "inr", "eur", "gbp"]),
  customer: z.string().nullable(),
  description: z.string().nullable(),
  metadata: z.record(z.string(), z.string()),
  status: z.enum([
    "requires_payment_method",
    "requires_confirmation",
    "processing",
    "succeeded",
    "canceled",
  ]),
  client_secret: z.string().min(1),
  latest_charge: z.string().nullable(),
  payment_method: z.string().nullable(),
  last_payment_error: z
    .object({
      type: z.literal("card_error"),
      code: z.string(),
      decline_code: z.string().optional(),
      message: z.string(),
    })
    .nullable(),
  created: z.number().int().positive(),
  livemode: z.literal(false),
});

export const webhookEndpointSchema = z.object({
  id: z.string().regex(/^we_/),
  object: z.literal("webhook_endpoint"),
  url: z.string().url(),
  enabled_events: z.array(z.string()),
  status: z.enum(["enabled", "disabled"]),
  created: z.number().int().positive(),
});

export const eventSchema = z.object({
  id: z.string().regex(/^evt_/),
  object: z.literal("event"),
  type: z.string().min(1),
  api_version: z.string().min(1),
  created: z.number().int().positive(),
  livemode: z.literal(false),
  pending_webhooks: z.number().int().nonnegative(),
  data: z.object({
    object: z.record(z.string(), z.unknown()),
  }),
  request: z.object({
    id: z.string().nullable(),
    idempotency_key: z.string().nullable(),
  }),
});

export function listSchema<T extends z.ZodType>(item: T) {
  return z.object({
    object: z.literal("list"),
    url: z.string(),
    has_more: z.boolean(),
    data: z.array(item),
  });
}
