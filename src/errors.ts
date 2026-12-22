export type StripeErrorType =
  | "api_error"
  | "card_error"
  | "idempotency_error"
  | "invalid_request_error";

export interface StripeErrorBody {
  type: StripeErrorType;
  message: string;
  code?: string;
  decline_code?: string;
  param?: string;
  charge?: string;
  payment_intent?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly type: StripeErrorType;
  readonly code?: string;
  readonly declineCode?: string;
  readonly param?: string;
  readonly charge?: string;
  readonly paymentIntent?: string;

  constructor(options: {
    status: number;
    type: StripeErrorType;
    message: string;
    code?: string;
    declineCode?: string;
    param?: string;
    charge?: string;
    paymentIntent?: string;
  }) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.type = options.type;
    this.code = options.code;
    this.declineCode = options.declineCode;
    this.param = options.param;
    this.charge = options.charge;
    this.paymentIntent = options.paymentIntent;
  }

  toJSON(): { error: StripeErrorBody } {
    const error: StripeErrorBody = {
      type: this.type,
      message: this.message,
    };
    if (this.code) error.code = this.code;
    if (this.declineCode) error.decline_code = this.declineCode;
    if (this.param) error.param = this.param;
    if (this.charge) error.charge = this.charge;
    if (this.paymentIntent) error.payment_intent = this.paymentIntent;
    return { error };
  }
}

export function invalidRequest(
  message: string,
  extras: { code?: string; param?: string; status?: number } = {},
): ApiError {
  return new ApiError({
    status: extras.status ?? 400,
    type: "invalid_request_error",
    message,
    code: extras.code,
    param: extras.param,
  });
}

export function authenticationError(message: string): ApiError {
  return new ApiError({
    status: 401,
    type: "invalid_request_error",
    message,
  });
}

export function cardError(options: {
  message: string;
  code: string;
  declineCode?: string;
  charge?: string;
  paymentIntent?: string;
}): ApiError {
  return new ApiError({
    status: 402,
    type: "card_error",
    message: options.message,
    code: options.code,
    declineCode: options.declineCode,
    charge: options.charge,
    paymentIntent: options.paymentIntent,
  });
}
