import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  constructEvent,
  signPayload,
  SignatureVerificationError,
} from "../../src/webhooks/signature.js";

const secret = "whsec_mock_local_only";
const payload = JSON.stringify({ id: "evt_123", object: "event", type: "charge.succeeded" });

describe("webhook signatures", () => {
  it("round-trips a signed payload", () => {
    const header = signPayload(payload, secret, 1_700_000_000);
    const event = constructEvent<{ id: string }>(payload, header, secret, 300, 1_700_000_010);
    assert.equal(event.id, "evt_123");
  });

  it("rejects a tampered body", () => {
    const header = signPayload(payload, secret, 1_700_000_000);
    assert.throws(
      () => constructEvent(payload.replace("evt_123", "evt_hack"), header, secret, 300, 1_700_000_010),
      SignatureVerificationError,
    );
  });

  it("rejects a stale timestamp", () => {
    const header = signPayload(payload, secret, 1_700_000_000);
    assert.throws(
      () => constructEvent(payload, header, secret, 300, 1_700_000_400),
      /tolerance/,
    );
  });

  it("ignores unsigned debug fields and still verifies v1", () => {
    const header = `${signPayload(payload, secret, 1_700_000_000)},payload=deadbeef`;
    const event = constructEvent<{ type: string }>(payload, header, secret, 300, 1_700_000_000);
    assert.equal(event.type, "charge.succeeded");
  });
});
