import { expect, test } from "@playwright/test";
import { customerSchema, listSchema, stripeErrorSchema } from "../contracts/schemas.js";
import { resetStore, TEST_CARDS } from "../helpers/api.js";

test.describe("customers", () => {
  test.beforeEach(async ({ request }) => {
    await resetStore(request);
  });

  test("creates and retrieves a customer", async ({ request }) => {
    const created = await request.post("/v1/customers", {
      data: {
        email: "ada@bank.example",
        name: "Ada Lovelace",
        metadata: { cif: "CIF1001" },
      },
    });
    expect(created.status()).toBe(200);
    const customer = customerSchema.parse(await created.json());
    expect(customer.email).toBe("ada@bank.example");
    expect(customer.metadata.cif).toBe("CIF1001");

    const fetched = await request.get(`/v1/customers/${customer.id}`);
    expect(fetched.status()).toBe(200);
    expect(customerSchema.parse(await fetched.json()).id).toBe(customer.id);
  });

  test("attaches a success card as the default source", async ({ request }) => {
    const created = await request.post("/v1/customers", {
      data: { email: "cardholder@bank.example", source: TEST_CARDS.visa },
    });
    const customer = customerSchema.parse(await created.json());
    expect(customer.default_source).toMatch(/^card_/);
  });

  test("returns 404 for an unknown customer", async ({ request }) => {
    const response = await request.get("/v1/customers/cus_missing");
    expect(response.status()).toBe(404);
    const body = stripeErrorSchema.parse(await response.json());
    expect(body.error.code).toBe("resource_missing");
  });

  test("rejects an invalid email", async ({ request }) => {
    const response = await request.post("/v1/customers", {
      data: { email: "not-an-email" },
    });
    expect(response.status()).toBe(400);
    stripeErrorSchema.parse(await response.json());
  });

  test("lists customers in a Stripe-style envelope", async ({ request }) => {
    await request.post("/v1/customers", { data: { email: "one@bank.example" } });
    const response = await request.get("/v1/customers");
    expect(response.status()).toBe(200);
    const list = listSchema(customerSchema).parse(await response.json());
    expect(list.data.length).toBeGreaterThan(0);
  });
});
