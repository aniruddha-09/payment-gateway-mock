import {
  describeCard,
  evaluateCard,
  parseCardInput,
} from "../domain/cards.js";
import { parseAmount, parseCurrency, parseMetadata } from "../domain/money.js";
import { cardError, invalidRequest } from "../errors.js";
import { createId, unixSeconds } from "../ids.js";
import { store } from "../store/memory-store.js";
import type { CardInput, Charge, Currency, ListResponse } from "../types.js";
import { emitEvent } from "../webhooks/dispatcher.js";
import { cardForCustomer, retrieveCustomer } from "./customers.js";

export interface ChargeContext {
  requestId?: string | null;
  idempotencyKey?: string | null;
}

export async function createCharge(
  body: Record<string, unknown>,
  context: ChargeContext = {},
): Promise<Charge> {
  const currency = parseCurrency(body.currency);
  const amount = parseAmount(body.amount, currency);
  const metadata = parseMetadata(body.metadata);
  const description = optionalString(body.description);
  const receiptEmail = optionalString(body.receipt_email);
  const customerId = optionalString(body.customer);

  if (customerId) {
    retrieveCustomer(customerId);
  }

  const card = resolveChargeCard(body, customerId);
  const paymentIntentId =
    typeof body.payment_intent === "string" ? body.payment_intent : createId("pi");

  return settleCharge({
    amount,
    currency,
    customerId,
    description,
    metadata,
    receiptEmail,
    card,
    paymentIntentId,
    context,
  });
}

export async function settleCharge(options: {
  amount: number;
  currency: Currency;
  customerId: string | null;
  description: string | null;
  metadata: Record<string, string>;
  receiptEmail: string | null;
  card: CardInput;
  paymentIntentId: string | null;
  context?: ChargeContext;
}): Promise<Charge> {
  const details = describeCard(options.card);
  const outcome = evaluateCard(options.card);
  const chargeId = createId("ch");
  const paymentMethodId = createId("pm");

  if (!outcome.ok) {
    const failed: Charge = {
      id: chargeId,
      object: "charge",
      amount: options.amount,
      amount_captured: 0,
      amount_refunded: 0,
      currency: options.currency,
      customer: options.customerId,
      description: options.description,
      metadata: options.metadata,
      payment_intent: options.paymentIntentId,
      payment_method: paymentMethodId,
      payment_method_details: { type: "card", card: details },
      status: "failed",
      paid: false,
      captured: false,
      refunded: false,
      disputed: false,
      failure_code: outcome.code ?? "card_declined",
      failure_message: outcome.message ?? "Your card was declined.",
      outcome: {
        network_status: "declined_by_network",
        reason: outcome.declineCode ?? outcome.code ?? "generic_decline",
        risk_level: "normal",
        seller_message: "The bank returned the decline code.",
        type: "issuer_declined",
      },
      receipt_email: options.receiptEmail,
      created: unixSeconds(),
      livemode: false,
    };
    store.charges.set(failed.id, failed);
    await emitEvent({
      type: "charge.failed",
      object: failed,
      requestId: options.context?.requestId,
      idempotencyKey: options.context?.idempotencyKey,
    });
    throw cardError({
      message: failed.failure_message ?? "Your card was declined.",
      code: failed.failure_code ?? "card_declined",
      declineCode: outcome.declineCode,
      charge: failed.id,
      paymentIntent: options.paymentIntentId ?? undefined,
    });
  }

  const charge: Charge = {
    id: chargeId,
    object: "charge",
    amount: options.amount,
    amount_captured: options.amount,
    amount_refunded: 0,
    currency: options.currency,
    customer: options.customerId,
    description: options.description,
    metadata: options.metadata,
    payment_intent: options.paymentIntentId,
    payment_method: paymentMethodId,
    payment_method_details: { type: "card", card: details },
    status: "succeeded",
    paid: true,
    captured: true,
    refunded: false,
    disputed: false,
    failure_code: null,
    failure_message: null,
    outcome: {
      network_status: "approved_by_network",
      reason: null,
      risk_level: "normal",
      seller_message: "Payment complete.",
      type: "authorized",
    },
    receipt_email: options.receiptEmail,
    created: unixSeconds(),
    livemode: false,
  };

  store.charges.set(charge.id, charge);
  await emitEvent({
    type: "charge.succeeded",
    object: charge,
    requestId: options.context?.requestId,
    idempotencyKey: options.context?.idempotencyKey,
  });
  return charge;
}

export function retrieveCharge(id: string): Charge {
  const charge = store.charges.get(id);
  if (!charge) {
    throw invalidRequest(`No such charge: ${id}`, {
      code: "resource_missing",
      param: "id",
      status: 404,
    });
  }
  return charge;
}

export function listCharges(limit = 10): ListResponse<Charge> {
  const data = [...store.charges.values()]
    .sort((a, b) => b.created - a.created)
    .slice(0, Math.min(Math.max(Number(limit) || 10, 1), 100));
  return {
    object: "list",
    url: "/v1/charges",
    has_more: store.charges.size > data.length,
    data,
  };
}

function resolveChargeCard(body: Record<string, unknown>, customerId: string | null): CardInput {
  if (body.source !== undefined) {
    return parseCardInput(body.source, "source");
  }
  if (body.payment_method_data !== undefined) {
    return parseCardInput(body.payment_method_data, "payment_method_data");
  }
  if (customerId) {
    return cardForCustomer(customerId);
  }
  throw invalidRequest("Must provide source, payment_method_data, or customer.", {
    param: "source",
  });
}

function optionalString(value: unknown): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  return String(value);
}
