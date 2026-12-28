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

interface VirtaxFailure { code: string; class: InfraKind; why?: unknown }

/**
 * A VirtaxError, recognized by its shape. This file must not import the virtax
 * package: loading it generates code from strings, which some runtimes
 * (Cloudflare Workers) forbid, and error normalization has to work everywhere.
 */
function virtaxFailure(error: unknown): VirtaxFailure | undefined {
  if (!(error instanceof Error)) return undefined;
  const f = (error as { failure?: unknown }).failure;
  if (!f || typeof f !== "object") return undefined;
  const { code, class: kind } = f as { code?: unknown; class?: unknown };
  return typeof code === "string" && typeof kind === "string" ? (f as VirtaxFailure) : undefined;
}

export function normalize(error: unknown, doing: string): InfraError {
  if (error instanceof InfraError) return error;
  const f = virtaxFailure(error);
  if (f && error instanceof Error) {
    const kind: InfraKind = f.code === "outcome-unknown" ? "outcome-unknown" : f.code === "timed-out" ? "timeout" : f.class;
    const why = typeof f.why === "string" && !error.message.includes(f.why) ? ` (${f.why})` : "";
    return new InfraError(kind, f.code, `Virtax could not ${doing}: ${error.message}${why}`, { cause: error });
  }
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return new InfraError("timeout", "timed-out", `Virtax did not ${doing} in time`, { cause: error });
  }
  return new InfraError("unavailable", "unknown", `Virtax could not ${doing}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
}
