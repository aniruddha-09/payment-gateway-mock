import { parseMetadata } from "../domain/money.js";
import { invalidRequest } from "../errors.js";
import { createId, unixSeconds } from "../ids.js";
import { store } from "../store/memory-store.js";
import type { ListResponse, Refund } from "../types.js";
import { emitEvent } from "../webhooks/dispatcher.js";
import { retrieveCharge, type ChargeContext } from "./charges.js";

const REFUND_REASONS = new Set(["duplicate", "fraudulent", "requested_by_customer"]);

export async function createRefund(
  body: Record<string, unknown>,
  context: ChargeContext = {},
): Promise<Refund> {
  const chargeId = typeof body.charge === "string" ? body.charge : null;
  const paymentIntentId =
    typeof body.payment_intent === "string" ? body.payment_intent : null;

  if (!chargeId && !paymentIntentId) {
    throw invalidRequest("Must provide charge or payment_intent.", { param: "charge" });
  }

  const charge = chargeId
    ? retrieveCharge(chargeId)
    : findChargeForPaymentIntent(paymentIntentId!);

  if (charge.status !== "succeeded") {
    throw invalidRequest("This charge cannot be refunded because it did not succeed.", {
      param: "charge",
      code: "charge_not_refundable",
    });
  }

  const remaining = charge.amount - charge.amount_refunded;
  if (remaining <= 0) {
    throw invalidRequest("Charge has already been refunded.", {
      param: "charge",
      code: "charge_already_refunded",
    });
  }

  const amount =
    body.amount === undefined || body.amount === null || body.amount === ""
      ? remaining
      : Number(body.amount);

  if (!Number.isInteger(amount) || amount <= 0) {
    throw invalidRequest("Invalid integer: amount must be a positive integer.", {
      param: "amount",
      code: "parameter_invalid_integer",
    });
  }
  if (amount > remaining) {
    throw invalidRequest(
      `Refund amount (${amount}) is greater than unrefunded amount on charge (${remaining}).`,
      { param: "amount", code: "amount_too_large" },
    );
  }

  let reason: Refund["reason"] = null;
  if (body.reason !== undefined && body.reason !== null && body.reason !== "") {
    if (typeof body.reason !== "string" || !REFUND_REASONS.has(body.reason)) {
      throw invalidRequest(
        "Invalid reason: must be duplicate, fraudulent, or requested_by_customer.",
        { param: "reason" },
      );
    }
    reason = body.reason as Refund["reason"];
  }

  const refund: Refund = {
    id: createId("re"),
    object: "refund",
    amount,
    currency: charge.currency,
    charge: charge.id,
    payment_intent: charge.payment_intent,
    reason,
    status: "succeeded",
    metadata: parseMetadata(body.metadata),
    created: unixSeconds(),
  };

  charge.amount_refunded += amount;
  charge.refunded = charge.amount_refunded === charge.amount;
  store.charges.set(charge.id, charge);
  store.refunds.set(refund.id, refund);

  await emitEvent({
    type: "charge.refunded",
    object: charge,
    requestId: context.requestId,
    idempotencyKey: context.idempotencyKey,
  });
  await emitEvent({
    type: "refund.created",
    object: refund,
    requestId: context.requestId,
    idempotencyKey: context.idempotencyKey,
  });

  return refund;
}

export function retrieveRefund(id: string): Refund {
  const refund = store.refunds.get(id);
  if (!refund) {
    throw invalidRequest(`No such refund: ${id}`, {
      code: "resource_missing",
      param: "id",
      status: 404,
    });
  }
  return refund;
}

export function listRefunds(limit = 10): ListResponse<Refund> {
  const data = [...store.refunds.values()]
    .sort((a, b) => b.created - a.created)
    .slice(0, Math.min(Math.max(Number(limit) || 10, 1), 100));
  return {
    object: "list",
    url: "/v1/refunds",
    has_more: store.refunds.size > data.length,
    data,
  };
}

function findChargeForPaymentIntent(paymentIntentId: string) {
  const intent = store.paymentIntents.get(paymentIntentId);
  if (!intent?.latest_charge) {
    throw invalidRequest(`No such payment_intent: ${paymentIntentId}`, {
      code: "resource_missing",
      param: "payment_intent",
      status: 404,
    });
  }
  return retrieveCharge(intent.latest_charge);
}
