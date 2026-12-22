# Payment Gateway Mock

[![CI](https://github.com/aniruddha-09/payment-gateway-mock/actions/workflows/ci.yml/badge.svg)](https://github.com/aniruddha-09/payment-gateway-mock/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)](tsconfig.json)
[![Playwright](https://img.shields.io/badge/API%20tests-Playwright-2ead33.svg)](playwright.config.ts)

A local, Stripe-like payment gateway with contract and API tests. Built as a portfolio project for SDET and SDE roles in fintech and banking: the mock implements the payment flows a merchant integration actually depends on, and the Playwright suite treats those responses as a frozen contract.

The mock runs entirely on your machine. Test keys, test PANs, and an in-memory store keep every run hermetic.

## Why this exists

Payment bugs are expensive. A checkout that retries without an idempotency key can double-charge. A webhook handler that skips signature verification can fulfill a forged `payment_intent.succeeded`. This repo is a small stand-in for that surface:

- **SDE view:** typed Express API, Stripe-shaped errors, idempotency replay, HMAC-signed webhooks, PAN never written to disk.
- **SDET view:** Playwright API tests, Zod response contracts, decline fixtures, auth matrices, and webhook verification against a live receiver.

This project is not affiliated with Stripe. The API is intentionally familiar so the tests read like real integration checks.

## Architecture

```mermaid
flowchart LR
  Client["Merchant app / curl / Playwright"] -->|"Bearer sk_test_"| API["Express mock API"]
  API --> Auth["API key + idempotency"]
  Auth --> Domain["Charges, customers, refunds, PaymentIntents"]
  Domain --> Cards["Test card router"]
  Domain --> Store[("In-memory store")]
  Domain --> Events["Event log"]
  Events -->|"Stripe-Signature HMAC"| Receiver["Merchant webhook receiver"]
  Suite["Playwright + Zod contracts"] --> API
  Suite --> Receiver
```

Request path:

1. Authenticate the caller (`sk_test_` secret key, or HTTP Basic as Stripe CLI does).
2. Replay a stored response when `Idempotency-Key` matches the original fingerprint.
3. Authorize against test card fixtures (`4242…` succeeds, `4000…0002` declines, `4000…9995` is insufficient funds).
4. Persist the resource in memory and emit a signed event to registered webhook URLs.

## Quick start

Requirements: Node.js 20+ (CI uses 22).

```bash
git clone https://github.com/aniruddha-09/payment-gateway-mock.git
cd payment-gateway-mock
cp .env.example .env
npm ci
npm start
```

The mock listens on [http://127.0.0.1:4242](http://127.0.0.1:4242). Health check: `GET /health`.

```bash
# Create a charge with the Visa success fixture
curl -s http://127.0.0.1:4242/v1/charges \
  -u sk_test_mock_local_only: \
  -H "Idempotency-Key: order-1001" \
  -d amount=2500 \
  -d currency=usd \
  -d "source[number]=4242424242424242" \
  -d "source[exp_month]=12" \
  -d "source[exp_year]=2034" \
  -d "source[cvc]=123"
```

Retry the same command: the mock returns the original charge and `Idempotent-Replayed: true`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Run the mock API |
| `npm run dev` | Run the mock with file watching |
| `npm test` | Unit tests, then Playwright API/contract tests |
| `npm run test:unit` | Card routing, HMAC signatures, idempotency fingerprints |
| `npm run test:api` | Starts the mock and hits it over HTTP |
| `npm run lint` | ESLint + TypeScript strict check |
| `npm run build` | Compile `src/` to `dist/` |

Playwright starts the mock through `webServer`, so `npm run test:api` boots the API itself. The suite uses the request fixture only.

## API

All `/v1/*` routes require a test-mode secret key. Publishable keys (`pk_test_`) and live keys (`sk_live_`) are rejected.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/v1/customers` | Create a customer, optionally attaching a card |
| `GET` | `/v1/customers/:id` | Retrieve a customer |
| `POST` | `/v1/charges` | Create a charge (JSON or form-encoded) |
| `GET` | `/v1/charges/:id` | Retrieve a charge, including failed charges |
| `POST` | `/v1/payment_intents` | Create a PaymentIntent |
| `POST` | `/v1/payment_intents/:id/confirm` | Confirm with a card; emits `payment_intent.succeeded` |
| `POST` | `/v1/refunds` | Full or partial refund |
| `POST` | `/v1/webhook_endpoints` | Register a merchant URL for signed events |
| `GET` | `/v1/events` | List emitted events and delivery state |
| `POST` | `/v1/test_helpers/reset` | Clear the in-memory store (tests / local only) |

List routes (`GET /v1/charges`, `/v1/customers`, `/v1/refunds`, `/v1/payment_intents`) return the Stripe list envelope: `{ object: "list", data, has_more, url }`.

A compact OpenAPI sketch lives in [`openapi.yaml`](openapi.yaml).

### Test cards

| Number | Result |
| --- | --- |
| `4242424242424242` | Succeeds (Visa) |
| `5555555555554444` | Succeeds (Mastercard) |
| `4000000000000002` | `card_declined` / `generic_decline` |
| `4000000000009995` | `card_declined` / `insufficient_funds` |
| `4000000000000069` | `expired_card` |
| `4000000000000127` | `incorrect_cvc` |
| `4000000000000119` | `processing_error` |
| `4242424242424241` | `incorrect_number` (fails Luhn) |

Tokens such as `tok_visa` and `tok_chargeDeclinedInsufficientFunds` map onto the same fixtures. Amounts are integers in the smallest currency unit (`2500` = $25.00).

### Error shape

Declines and validation failures use a Stripe-like envelope:

```json
{
  "error": {
    "type": "card_error",
    "code": "card_declined",
    "decline_code": "insufficient_funds",
    "message": "Your card has insufficient funds.",
    "charge": "ch_…"
  }
}
```

HTTP status codes: `401` missing/invalid key, `402` card error, `403` publishable key on a secret route, `404` unknown resource, `409` idempotency key still in flight.

### Webhooks

Register an endpoint, then create a charge. The mock POSTs a JSON event with:

```
Stripe-Signature: t=<unix>,v1=<hmac_sha256(secret, "<t>.<rawBody>")>
```

Verify with the raw body, the header, and `WEBHOOK_SECRET`. The helper in `src/webhooks/signature.ts` follows the same rules a merchant handler should: require `t` and `v1`, ignore unsigned debug fields, reject stale timestamps, and compare digests in constant time.

## Test strategy

The suite is split on purpose. Each layer catches a different class of bug.

| Layer | Command | Catches | Misses |
| --- | --- | --- | --- |
| Unit | `npm run test:unit` | Luhn checks, fixture → decline-code mapping, HMAC round-trip, stable idempotency fingerprints, form-body expansion | Wrong status codes, auth middleware, webhook delivery over HTTP |
| API / contract | `npm run test:api` | Happy paths, 4xx/402 matrices, schema drift (Zod), idempotent replay, signed webhook delivery to a real receiver | Pure function edge cases already covered above |

Contract tests parse every successful resource through a Zod schema (`tests/contracts/schemas.ts`). If a field is renamed, a type widens, or `livemode` starts leaking `true`, the suite fails even when the HTTP status is still 200. That is the check a consumer integration actually needs.

The contract lives in-repo as Zod schemas because this mock has one provider and one contract owner. That keeps the feedback loop local and CI-fast. A Pact broker would become useful once a second service consumed the same API.

Workers are pinned to 1 because the store is process-wide and in-memory. Each spec resets state through `POST /v1/test_helpers/reset`.

## CI

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs on push to `main` and on every pull request:

1. `npm ci`
2. `npm run lint` (ESLint + `tsc --noEmit`)
3. `npm run test:unit`
4. `npm run test:api` with `CI=true` (Playwright boots the mock itself)

Any failed assertion fails the job. After the repo is on GitHub, the badge at the top of this README tracks that workflow.

## Project layout

```
src/
  app.ts                 Express wiring, auth, error handler
  domain/                Card fixtures, money validation
  http/                  Auth, idempotency, form-body expansion
  services/              Customers, charges, refunds, PaymentIntents
  store/memory-store.ts  Process-local maps
  webhooks/              HMAC sign/verify and delivery
tests/
  unit/                  Fast node:test coverage
  api/                   Playwright HTTP specs
  contracts/schemas.ts   Zod response contracts
.github/workflows/ci.yml
openapi.yaml
```

## Configuration

Copy [`.env.example`](.env.example). Defaults are local mock values, not credentials:

- `API_SECRET_KEY=sk_test_mock_local_only`
- `API_PUBLISHABLE_KEY=pk_test_mock_local_only`
- `WEBHOOK_SECRET=whsec_mock_local_only`

Card numbers are used to decide the fixture outcome, then dropped. The store keeps last4, brand, and fingerprint. Saved customer cards retain the fixture PAN in process memory so a later charge can re-evaluate the same test card; nothing is written to disk.

## Suggested GitHub topics

`payments` `fintech` `stripe-mock` `contract-testing` `api-testing` `playwright` `sdet` `typescript` `nodejs`

## License

[MIT](LICENSE) © 2026 Aniruddha Yadav
