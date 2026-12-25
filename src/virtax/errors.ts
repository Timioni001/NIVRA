import { VirtaxError } from "virtax";

export type InfraKind = "invalid" | "missing" | "conflict" | "exhausted" | "forbidden" | "unavailable" | "timeout" | "outcome-unknown";

/** Every Virtax failure in one shape. `code` keeps the cluster's own word for it. */
export class InfraError extends Error {
  readonly kind: InfraKind;
  readonly code: string;
  constructor(kind: InfraKind, code: string, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "InfraError";
    this.kind = kind;
    this.code = code;
  }
  /** Whether asking again later can help. */
  get transient(): boolean {
    return this.kind === "unavailable" || this.kind === "timeout" || this.kind === "exhausted" || this.kind === "outcome-unknown";
  }
}

export function normalize(error: unknown, doing: string): InfraError {
  if (error instanceof InfraError) return error;
  if (error instanceof VirtaxError) {
    const f = error.failure;
    const kind: InfraKind = f.code === "outcome-unknown" ? "outcome-unknown" : f.code === "timed-out" ? "timeout" : f.class;
    const why = "why" in f && typeof f.why === "string" && !error.message.includes(f.why) ? ` (${f.why})` : "";
    return new InfraError(kind, f.code, `Virtax could not ${doing}: ${error.message}${why}`, { cause: error });
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return new InfraError("timeout", "timed-out", `Virtax did not ${doing} in time`, { cause: error });
  }
  return new InfraError("unavailable", "unknown", `Virtax could not ${doing}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
}
