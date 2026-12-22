import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  describeCard,
  evaluateCard,
  luhnValid,
  parseCardInput,
  resolveToken,
} from "../../src/domain/cards.js";

describe("card fixtures", () => {
  it("accepts the Visa success PAN and rejects a Luhn failure", () => {
    assert.equal(luhnValid("4242424242424242"), true);
    assert.equal(luhnValid("4242424242424241"), false);
  });

  it("maps tok_visa onto the success fixture", () => {
    const card = resolveToken("tok_visa");
    assert.equal(card.number, "4242424242424242");
    assert.equal(evaluateCard(card).ok, true);
    assert.equal(describeCard(card).last4, "4242");
  });

  it("declines insufficient-funds and generic-decline fixtures", () => {
    const funds = evaluateCard({
      number: "4000000000009995",
      exp_month: 12,
      exp_year: 2034,
    });
    assert.equal(funds.ok, false);
    assert.equal(funds.declineCode, "insufficient_funds");

    const declined = evaluateCard({
      number: "4000000000000002",
      exp_month: 12,
      exp_year: 2034,
    });
    assert.equal(declined.ok, false);
    assert.equal(declined.code, "card_declined");
  });

  it("rejects an incorrect card number before authorization", () => {
    assert.throws(
      () =>
        parseCardInput({
          number: "4242424242424241",
          exp_month: 12,
          exp_year: 2034,
          cvc: "123",
        }),
      /card number is incorrect/,
    );
  });
});
