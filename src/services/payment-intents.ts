import { parseCardInput } from "../domain/cards.js";
import { parseAmount, parseCurrency, parseMetadata } from "../domain/money.js";
import { ApiError, invalidRequest } from "../errors.js";
import { createId, unixSeconds } from "../ids.js";
import { store } from "../store/memory-store.js";
import type { ListResponse, PaymentIntent } from "../types.js";
import { emitEvent } from "../webhooks/dispatcher.js";
import { settleCharge, type ChargeContext } from "./charges.js";
import { cardForCustomer, retrieveCustomer } from "./customers.js";

export async function createPaymentIntent(
  body: Record<string, unknown>,
  context: ChargeContext = {},
): Promise<PaymentIntent> {
  const currency = parseCurrency(body.currency);
  const amount = parseAmount(body.amount, currency);
  const customerId =
    body.customer === undefined || body.customer === null || body.customer === ""
      ? null
      : String(body.customer);
  if (customerId) {
    retrieveCustomer(customerId);
  }

  const intent: PaymentIntent = {
    id: createId("pi"),
    object: "payment_intent",
    amount,
    amount_received: 0,
    currency,
    customer: customerId,
    description:
      body.description === undefined || body.description === null
        ? null
        : String(body.description),
    metadata: parseMetadata(body.metadata),
    status:
      body.payment_method || body.payment_method_data || body.source
        ? "requires_confirmation"
        : "requires_payment_method",
    client_secret: "",
    latest_charge: null,
    payment_method: null,
    last_payment_error: null,
    created: unixSeconds(),
    livemode: false,
  };
  intent.client_secret = `${intent.id}_secret_${createId("sec").slice(4)}`;
  store.paymentIntents.set(intent.id, intent);

  await emitEvent({
    type: "payment_intent.created",
    object: intent,
    requestId: context.requestId,
    idempotencyKey: context.idempotencyKey,
  });

  const shouldConfirm = body.confirm === true || body.confirm === "true";
  if (shouldConfirm) {
    return confirmPaymentIntent(intent.id, body, context);
  }
  return intent;
}

export async function confirmPaymentIntent(
  id: string,
  body: Record<string, unknown>,
  context: ChargeContext = {},
): Promise<PaymentIntent> {
  const intent = retrievePaymentIntent(id);
  if (intent.status === "succeeded") {
    throw invalidRequest("This PaymentIntent has already succeeded.", {
      code: "payment_intent_unexpected_state",
    });
  }
  if (intent.status === "canceled") {
    throw invalidRequest("This PaymentIntent has been canceled.", {
      code: "payment_intent_unexpected_state",
    });
  }

  const card =
    body.payment_method_data !== undefined
      ? parseCardInput(body.payment_method_data, "payment_method_data")
      : body.source !== undefined
        ? parseCardInput(body.source, "source")
        : body.payment_method !== undefined
          ? parseCardInput(body.payment_method, "payment_method")
          : intent.customer
            ? cardForCustomer(intent.customer)
            : null;

  if (!card) {
    throw invalidRequest(
      "PaymentIntent confirmation requires a payment method, source, or customer default source.",
      { param: "payment_method" },
    );
  }

  intent.status = "processing";
  store.paymentIntents.set(intent.id, intent);

  try {
    const charge = await settleCharge({
      amount: intent.amount,
      currency: intent.currency,
      customerId: intent.customer,
      description: intent.description,
      metadata: intent.metadata,
      receiptEmail: null,
      card,
      paymentIntentId: intent.id,
      context,
    });

    intent.status = "succeeded";
    intent.amount_received = intent.amount;
    intent.latest_charge = charge.id;
    intent.payment_method = charge.payment_method;
    intent.last_payment_error = null;
    store.paymentIntents.set(intent.id, intent);

    await emitEvent({
      type: "payment_intent.succeeded",
      object: intent,
      requestId: context.requestId,
      idempotencyKey: context.idempotencyKey,
    });
    return intent;
  } catch (error) {
    if (error instanceof ApiError && error.type === "card_error") {
      intent.status = "requires_payment_method";
      intent.latest_charge = error.charge ?? null;
      intent.last_payment_error = {
        type: "card_error",
        code: error.code ?? "card_declined",
        decline_code: error.declineCode,
        message: error.message,
      };
      store.paymentIntents.set(intent.id, intent);
      await emitEvent({
        type: "payment_intent.payment_failed",
        object: intent,
        requestId: context.requestId,
        idempotencyKey: context.idempotencyKey,
      });
    }
    throw error;
  }
}

export function retrievePaymentIntent(id: string): PaymentIntent {
  const intent = store.paymentIntents.get(id);
  if (!intent) {
    throw invalidRequest(`No such payment_intent: ${id}`, {
      code: "resource_missing",
      param: "intent",
      status: 404,
    });
  }
  return intent;
}

export function listPaymentIntents(limit = 10): ListResponse<PaymentIntent> {
  const data = [...store.paymentIntents.values()]
    .sort((a, b) => b.created - a.created)
    .slice(0, Math.min(Math.max(Number(limit) || 10, 1), 100));
  return {
    object: "list",
    url: "/v1/payment_intents",
    has_more: store.paymentIntents.size > data.length,
    data,
  };
}
