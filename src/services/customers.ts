import { describeCard, isDeclineFixture, parseCardInput } from "../domain/cards.js";
import { parseMetadata } from "../domain/money.js";
import { invalidRequest } from "../errors.js";
import { createId, unixSeconds } from "../ids.js";
import { store } from "../store/memory-store.js";
import type { CardInput, Customer, ListResponse, StoredCard } from "../types.js";

export function createCustomer(body: Record<string, unknown>): Customer {
  const email = optionalString(body.email, "email");
  const name = optionalString(body.name, "name");
  const description = optionalString(body.description, "description");
  const metadata = parseMetadata(body.metadata);

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw invalidRequest("Invalid email address.", { param: "email" });
  }

  const customer: Customer = {
    id: createId("cus"),
    object: "customer",
    email,
    name,
    description,
    metadata,
    default_source: null,
    created: unixSeconds(),
    livemode: false,
  };

  store.customers.set(customer.id, customer);

  if (body.source !== undefined) {
    attachCard(customer, parseCardInput(body.source, "source"));
  }

  return store.customers.get(customer.id)!;
}

export function retrieveCustomer(id: string): Customer {
  const customer = store.customers.get(id);
  if (!customer) {
    throw invalidRequest(`No such customer: ${id}`, {
      code: "resource_missing",
      param: "id",
      status: 404,
    });
  }
  return customer;
}

export function listCustomers(limit = 10): ListResponse<Customer> {
  const data = [...store.customers.values()]
    .sort((a, b) => b.created - a.created)
    .slice(0, clampLimit(limit));
  return {
    object: "list",
    url: "/v1/customers",
    has_more: store.customers.size > data.length,
    data,
  };
}

export function attachCard(customer: Customer, card: CardInput): StoredCard {
  if (isDeclineFixture(card.number)) {
    throw invalidRequest(
      "This card was declined and cannot be attached to a customer. Use a decline-after-attach fixture in a live Stripe integration.",
      { param: "source", code: "card_declined" },
    );
  }

  const details = describeCard(card);
  const stored: StoredCard = {
    id: createId("card"),
    customer: customer.id,
    number_last4: details.last4,
    brand: details.brand,
    exp_month: details.exp_month,
    exp_year: details.exp_year,
    fingerprint: details.fingerprint,
    funding: details.funding,
    country: details.country,
    fixture_number: card.number,
  };
  store.cards.set(stored.id, stored);
  customer.default_source = stored.id;
  store.customers.set(customer.id, customer);
  return stored;
}

export function cardForCustomer(customerId: string): CardInput {
  const customer = retrieveCustomer(customerId);
  if (!customer.default_source) {
    throw invalidRequest("Customer has no attached payment source.", {
      param: "customer",
      code: "missing",
    });
  }
  const card = store.cards.get(customer.default_source);
  if (!card) {
    throw invalidRequest("Customer has no attached payment source.", {
      param: "customer",
      code: "missing",
    });
  }
  return {
    number: card.fixture_number,
    exp_month: card.exp_month,
    exp_year: card.exp_year,
  };
}

function optionalString(value: unknown, param: string): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  if (typeof value !== "string") {
    throw invalidRequest(`Invalid string: ${param}.`, { param });
  }
  return value;
}

export function clampLimit(limit: unknown): number {
  const parsed = Number(limit ?? 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return 10;
  }
  return Math.min(parsed, 100);
}
