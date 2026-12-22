import express, { type NextFunction, type Request, type Response } from "express";
import { config } from "./config.js";
import { ApiError, invalidRequest } from "./errors.js";
import { requireApiKey, requireSecretKey } from "./http/auth.js";
import { idempotencyMiddleware } from "./http/idempotency.js";
import { expandFormBody } from "./http/parse-body.js";
import { createId } from "./ids.js";
import { logRequest } from "./logger.js";
import { createCharge, listCharges, retrieveCharge } from "./services/charges.js";
import { createCustomer, listCustomers, retrieveCustomer } from "./services/customers.js";
import {
  confirmPaymentIntent,
  createPaymentIntent,
  listPaymentIntents,
  retrievePaymentIntent,
} from "./services/payment-intents.js";
import { createRefund, listRefunds, retrieveRefund } from "./services/refunds.js";
import {
  createWebhookEndpoint,
  listGatewayEvents,
  listWebhookEndpoints,
  retrieveEvent,
} from "./services/webhooks.js";
import { store } from "./store/memory-store.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.use((req, res, next) => {
    req.requestId = createId("req");
    res.setHeader("Request-Id", req.requestId);
    res.setHeader("Stripe-Version", "2026-12-16.mock");
    next();
  });

  app.use((req, _res, next) => {
    if (req.is("application/x-www-form-urlencoded")) {
      req.body = expandFormBody(req.body);
    }
    next();
  });

  app.use((req, res, next) => {
    res.on("finish", () => {
      logRequest(req.method, req.path, res.statusCode, req.requestId ?? "req_unknown");
    });
    next();
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "payment-gateway-mock" });
  });

  app.get("/", (_req, res) => {
    res.json({
      service: "payment-gateway-mock",
      docs: "See README.md for endpoints, test cards, and how to run the contract suite.",
      health: "/health",
    });
  });

  const v1 = express.Router();
  v1.use(requireApiKey);
  v1.use(requireSecretKey);
  v1.use(idempotencyMiddleware);

  v1.post("/customers", (req, res) => {
    res.status(200).json(createCustomer(asBody(req)));
  });
  v1.get("/customers", (req, res) => {
    res.json(listCustomers(Number(req.query.limit)));
  });
  v1.get("/customers/:id", (req, res) => {
    res.json(retrieveCustomer(routeId(req.params.id)));
  });

  v1.post("/charges", async (req, res) => {
    const charge = await createCharge(asBody(req), requestContext(req));
    res.status(200).json(charge);
  });
  v1.get("/charges", (req, res) => {
    res.json(listCharges(Number(req.query.limit)));
  });
  v1.get("/charges/:id", (req, res) => {
    res.json(retrieveCharge(routeId(req.params.id)));
  });

  v1.post("/payment_intents", async (req, res) => {
    const intent = await createPaymentIntent(asBody(req), requestContext(req));
    res.status(200).json(intent);
  });
  v1.get("/payment_intents", (req, res) => {
    res.json(listPaymentIntents(Number(req.query.limit)));
  });
  v1.get("/payment_intents/:id", (req, res) => {
    res.json(retrievePaymentIntent(routeId(req.params.id)));
  });
  v1.post("/payment_intents/:id/confirm", async (req, res) => {
    const intent = await confirmPaymentIntent(
      routeId(req.params.id),
      asBody(req),
      requestContext(req),
    );
    res.status(200).json(intent);
  });

  v1.post("/refunds", async (req, res) => {
    const refund = await createRefund(asBody(req), requestContext(req));
    res.status(200).json(refund);
  });
  v1.get("/refunds", (req, res) => {
    res.json(listRefunds(Number(req.query.limit)));
  });
  v1.get("/refunds/:id", (req, res) => {
    res.json(retrieveRefund(routeId(req.params.id)));
  });

  v1.post("/webhook_endpoints", (req, res) => {
    res.status(200).json(createWebhookEndpoint(asBody(req)));
  });
  v1.get("/webhook_endpoints", (_req, res) => {
    res.json(listWebhookEndpoints());
  });
  v1.get("/events", (req, res) => {
    res.json(listGatewayEvents(Number(req.query.limit)));
  });
  v1.get("/events/:id", (req, res) => {
    res.json(retrieveEvent(routeId(req.params.id)));
  });

  v1.post("/test_helpers/reset", (_req, res) => {
    if (!config.allowTestHelpers) {
      throw invalidRequest("Test helpers are disabled.", { status: 404 });
    }
    store.reset();
    res.json({ object: "test_helpers.reset", reset: true });
  });

  app.use("/v1", v1);

  app.use((error: unknown, _req: Request, _res: Response, next: NextFunction) => {
    if (error instanceof SyntaxError) {
      next(invalidRequest("Invalid JSON payload.", { code: "invalid_json" }));
      return;
    }
    next(error);
  });

  app.use((req, _res, next) => {
    next(
      invalidRequest(`Unrecognized request URL (${req.method}: ${req.path}).`, {
        status: 404,
      }),
    );
  });

  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    const apiError =
      error instanceof ApiError
        ? error
        : new ApiError({
            status: 500,
            type: "api_error",
            message: "An error occurred in the mock gateway. Check server logs.",
          });

    if (!(error instanceof ApiError)) {
      console.error(error);
    }

    res.status(apiError.status).json(apiError.toJSON());
  });

  return app;
}

function asBody(req: Request): Record<string, unknown> {
  if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
    return {};
  }
  return req.body as Record<string, unknown>;
}

function requestContext(req: Request) {
  return {
    requestId: req.requestId,
    idempotencyKey: req.header("idempotency-key") ?? null,
  };
}

function routeId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}
