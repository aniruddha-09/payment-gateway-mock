import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request } from "express";
import { fingerprintRequest } from "../../src/http/idempotency.js";
import { expandFormBody } from "../../src/http/parse-body.js";

describe("request fingerprinting", () => {
  it("is stable across key order", () => {
    const left = fingerprintRequest({
      method: "POST",
      path: "/charges",
      body: { currency: "usd", amount: 2000 },
    } as Request);
    const right = fingerprintRequest({
      method: "POST",
      path: "/charges",
      body: { amount: 2000, currency: "usd" },
    } as Request);
    assert.equal(left, right);
  });

  it("changes when the amount changes", () => {
    const left = fingerprintRequest({
      method: "POST",
      path: "/charges",
      body: { amount: 2000, currency: "usd" },
    } as Request);
    const right = fingerprintRequest({
      method: "POST",
      path: "/charges",
      body: { amount: 2500, currency: "usd" },
    } as Request);
    assert.notEqual(left, right);
  });
});

describe("form body expansion", () => {
  it("expands Stripe-style bracket keys", () => {
    const expanded = expandFormBody({
      amount: "2000",
      currency: "usd",
      "source[number]": "4242424242424242",
      "source[exp_month]": "12",
      "metadata[order_id]": "ord_1",
    });
    assert.deepEqual(expanded, {
      amount: "2000",
      currency: "usd",
      source: { number: "4242424242424242", exp_month: "12" },
      metadata: { order_id: "ord_1" },
    });
  });
});
