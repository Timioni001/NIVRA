export type ErrorCode =
  | "invalid_request" | "unauthenticated" | "forbidden" | "not_found" | "conflict" | "quota_exceeded" | "rate_limited"
  | "idempotency_mismatch" | "infrastructure_disconnected" | "infrastructure_error" | "internal";

const STATUS: Record<ErrorCode, number> = {
  invalid_request: 400, unauthenticated: 401, forbidden: 403, not_found: 404, conflict: 409, quota_exceeded: 422,
  rate_limited: 429, idempotency_mismatch: 422, infrastructure_disconnected: 503, infrastructure_error: 502, internal: 500,
};

/** The one error shape the API answers with. Messages are written for the person reading them. */
export class AppError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details?: unknown;
  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }
}

export const notFound = (what: string) => new AppError("not_found", `This ${what} doesn't exist or you don't have access to it.`);
export const conflict = (message: string) => new AppError("conflict", message);
export const invalid = (message: string, details?: unknown) => new AppError("invalid_request", message, details);
