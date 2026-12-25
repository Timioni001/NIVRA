import type * as T from "./types.ts";

export type * from "./types.ts";

/** Any answer that is not a success. `message` is written to be shown to a person. */
export class NivraError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId?: string;
  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = "NivraError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export interface Options {
  /** Where NIVRA runs, such as https://nivra.example.com. Left out in a browser: this page's own server. */
  url?: string;
  /** An API key. Left out in a browser: the signed-in session. */
  apiKey?: string;
  fetch?: typeof fetch;
}
interface Send { query?: object; body?: unknown; signal?: AbortSignal; idempotencyKey?: string }

export class Nivra {
  private readonly o: Options;
  constructor(options: Options = {}) { this.o = options; }

  /** One call. Reads, and changes that carry an idempotency key, are tried again when the network or the server is briefly away. */
  async request<R>(method: string, path: string, { query, body, signal, idempotencyKey }: Send = {}): Promise<R> {
    const r = await this.send(method, path, { query, body, signal, idempotencyKey });
    return (r.status === 204 ? undefined : await r.json()) as R;
  }

  private async send(method: string, path: string, { query, body, signal, idempotencyKey }: Send): Promise<Response> {
    const search = new URLSearchParams(Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();
    const headers: Record<string, string> = {};
    if (this.o.apiKey) headers.authorization = `Bearer ${this.o.apiKey}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
    const repeatable = method === "GET" || Boolean(idempotencyKey);
    for (let attempt = 1; ; attempt++) {
      let r: Response;
      try {
        r = await (this.o.fetch ?? fetch)(`${(this.o.url ?? "").replace(/\/$/, "")}/api/v1${path}${search ? `?${search}` : ""}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
      } catch (error) {
        if (signal?.aborted) throw error;
        if (repeatable && attempt < 3) { await wait(300 * 2 ** attempt); continue; }
        throw new NivraError(0, "network", `NIVRA can't be reached${this.o.url ? ` at ${this.o.url}` : ""}. Check your connection and that the server is running.`);
      }
      if (r.ok) return r;
      const e = ((await r.json().catch(() => null)) as { error?: { code: string; message: string; details?: unknown; request_id?: string } } | null)?.error;
      const passing = r.status === 429 || r.status === 502 || r.status === 504;
      if (passing && repeatable && attempt < 3 && e?.code !== "infrastructure_error") { await wait(Math.min(Number(r.headers.get("retry-after") ?? 0) * 1000 || 300 * 2 ** attempt, 10_000)); continue; }
      throw new NivraError(r.status, e?.code ?? "unknown", e?.message ?? `The server answered ${r.status}.`, e?.details, e?.request_id);
    }
  }

  private get = <R>(path: string, query?: object, signal?: AbortSignal) => this.request<R>("GET", path, { query, signal });
  private post = <R>(path: string, body: unknown = {}, idempotencyKey: string | undefined = crypto.randomUUID?.()) => this.request<R>("POST", path, { body, idempotencyKey });
  private del = <R = void>(path: string) => this.request<R>("DELETE", path);

  readonly auth = {
    signUp: (b: { email: string; name: string; password: string; organization?: string; invitation?: string }) => this.request<{ org_id: string }>("POST", "/auth/sign-up", { body: b }),
    signIn: (b: { email: string; password: string }) => this.request<{ org_id: string }>("POST", "/auth/sign-in", { body: b }),
    signOut: () => this.request<void>("POST", "/auth/sign-out", { body: {} }),
    switchOrganization: (org_id: string) => this.request<void>("POST", "/me/organization", { body: { org_id } }),
  };
  me = () => this.get<T.Me>("/me");
  overview = () => this.get<T.Overview>("/overview");
  usage = (days = 30) => this.get<T.Usage>("/usage", { days });
  events = (q: T.PageQuery = {}) => this.get<T.Page<T.EventRecord>>("/events", q);
  auditEvents = (q: T.PageQuery = {}) => this.get<T.Page<T.AuditEvent>>("/audit-events", q);

  readonly projects = {
    list: () => this.get<T.Page<T.Project>>("/projects"),
    get: (id: string) => this.get<T.ProjectDetail>(`/projects/${id}`),
    create: (b: { name: string; description?: string }) => this.post<T.Project>("/projects", b),
    update: (id: string, b: { name?: string; description?: string; archived?: boolean }) => this.request<T.Project>("PATCH", `/projects/${id}`, { body: b }),
    setSecret: (id: string, name: string, value: string) => this.request<void>("PUT", `/projects/${id}/secrets/${name}`, { body: { value } }),
    removeSecret: (id: string, name: string) => this.del(`/projects/${id}/secrets/${name}`),
    createNetworkPolicy: (b: { project_id: string; name: string; mode: T.NetworkPolicy["mode"]; rules?: T.EgressRule[] }) => this.post<T.NetworkPolicy>("/network-policies", b),
    removeNetworkPolicy: (id: string) => this.del(`/network-policies/${id}`),
  };
  readonly environments = {
    list: (q: T.PageQuery = {}) => this.get<T.Page<T.Environment>>("/environments", q),
    get: (id: string) => this.get<T.EnvironmentDetail>(`/environments/${id}`),
    create: (b: T.CreateEnvironment, idempotencyKey?: string) => this.post<T.EnvironmentDetail>("/environments", b, idempotencyKey),
    start: (id: string) => this.post<T.EnvironmentDetail>(`/environments/${id}/start`),
    stop: (id: string) => this.post<T.EnvironmentDetail>(`/environments/${id}/stop`),
    exec: (id: string, command: string, timeout_s = 30) => this.request<T.CommandResult>("POST", `/environments/${id}/exec`, { body: { command, timeout_s } }),
    setNetworkPolicy: (id: string, network_policy_id: string | null) => this.request<T.EnvironmentDetail>("PUT", `/environments/${id}/network-policy`, { body: { network_policy_id } }),
    destroy: (id: string) => this.del<T.EnvironmentDetail>(`/environments/${id}`),
  };
  readonly templates = {
    list: (q: T.PageQuery = {}) => this.get<T.Page<T.Template>>("/templates", q),
    get: (id: string) => this.get<T.TemplateDetail>(`/templates/${id}`),
    create: (b: T.CreateTemplate, idempotencyKey?: string) => this.post<T.TemplateDetail>("/templates", b, idempotencyKey),
    remove: (id: string) => this.del(`/templates/${id}`),
  };
  readonly checkpoints = {
    list: (q: T.PageQuery = {}) => this.get<T.Page<T.Checkpoint>>("/checkpoints", q),
    get: (id: string) => this.get<T.CheckpointDetail>(`/checkpoints/${id}`),
    create: (b: { environment_id: string; name: string }, idempotencyKey?: string) => this.post<T.CheckpointDetail>("/checkpoints", b, idempotencyKey),
    remove: (id: string) => this.del(`/checkpoints/${id}`),
  };
  readonly forks = {
    list: (q: T.PageQuery = {}) => this.get<T.Page<T.ForkGroup>>("/forks", q),
    get: (id: string) => this.get<T.ForkGroupDetail>(`/forks/${id}`),
    create: (b: T.CreateFork, idempotencyKey?: string) => this.post<T.ForkGroupDetail>("/forks", b, idempotencyKey),
  };
  readonly executions = {
    list: (q: T.PageQuery = {}) => this.get<T.Page<T.Execution>>("/executions", q),
    get: (id: string) => this.get<T.ExecutionDetail>(`/executions/${id}`),
    submit: (b: T.CreateExecution, idempotencyKey?: string) => this.post<T.ExecutionDetail>("/executions", b, idempotencyKey),
    cancel: (id: string) => this.post<T.ExecutionDetail>(`/executions/${id}/cancel`),
    rerun: (id: string, idempotencyKey?: string) => this.post<T.ExecutionDetail>(`/executions/${id}/rerun`, {}, idempotencyKey),
    /** Answers when every branch has an outcome. */
    wait: async (id: string, options: { pollMs?: number; signal?: AbortSignal; onChange?: (e: T.ExecutionDetail) => void } = {}): Promise<T.ExecutionDetail> => {
      for (let last = ""; ; await wait(options.pollMs ?? 1000)) {
        options.signal?.throwIfAborted();
        const e = await this.executions.get(id);
        const now = e.branches.map((b) => b.status).join();
        if (now !== last) options.onChange?.(e);
        last = now;
        if (e.branches.every((b) => b.outcome)) return e;
      }
    },
  };
  readonly branches = {
    get: (id: string) => this.get<T.Branch>(`/branches/${id}`),
    cancel: (id: string) => this.post<T.Branch>(`/branches/${id}/cancel`),
    logs: (id: string, q: { after?: number; limit?: number; wait?: number } = {}, signal?: AbortSignal) => this.get<T.Logs>(`/branches/${id}/logs`, q, signal),
    /** Every line in order, live until the branch ends. */
    follow: (id: string, after = 0, signal?: AbortSignal): AsyncGenerator<T.LogLine> => follow(this, id, after, signal),
  };
  readonly artifacts = {
    list: (q: T.PageQuery & { execution_id?: string; branch_id?: string } = {}) => this.get<T.Page<T.Artifact>>("/artifacts", q),
    download: async (id: string): Promise<Uint8Array> => new Uint8Array(await (await this.send("GET", `/artifacts/${id}/content`, {})).arrayBuffer()),
  };
  readonly settings = {
    virtax: () => this.get<T.VirtaxConnection>("/virtax"),
    connectVirtax: (b: { endpoint: string; api_key: string }) => this.request<T.VirtaxConnection>("PUT", "/virtax", { body: b }),
    disconnectVirtax: () => this.del("/virtax"),
    apiKeys: () => this.get<T.Page<T.ApiKey>>("/api-keys"),
    createApiKey: (b: { name: string; role?: T.Role; project_id?: string | null; expires_in_days?: number | null }) => this.request<T.ApiKey & { key: string }>("POST", "/api-keys", { body: b }),
    revokeApiKey: (id: string) => this.del(`/api-keys/${id}`),
    members: () => this.get<{ members: T.Member[]; invitations: T.Invitation[] }>("/members"),
    setRole: (id: string, role: T.Role) => this.request<void>("PATCH", `/members/${id}`, { body: { role } }),
    removeMember: (id: string) => this.del(`/members/${id}`),
    invite: (b: { email: string; role?: T.Role }) => this.request<T.Invitation & { token: string }>("POST", "/invitations", { body: b }),
    acceptInvitation: (token: string) => this.request<{ org_id: string }>("POST", "/invitations/accept", { body: { token } }),
    revokeInvitation: (id: string) => this.del(`/invitations/${id}`),
    modelProviders: () => this.get<T.Page<T.ModelProvider>>("/model-providers"),
    createModelProvider: (b: { name: string; kind: T.ModelProvider["kind"]; base_url: string; model: string; api_key: string }) => this.request<T.ModelProvider>("POST", "/model-providers", { body: b }),
    removeModelProvider: (id: string) => this.del(`/model-providers/${id}`),
    setQuotas: (q: T.Quotas) => this.request<T.Quotas>("PUT", "/quotas", { body: q }),
  };
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function* follow(client: Nivra, id: string, after: number, signal?: AbortSignal): AsyncGenerator<T.LogLine> {
  for (;;) {
    const r = await client.branches.logs(id, { after, wait: 20, limit: 1000 }, signal);
    yield* r.lines;
    after = r.next;
    if (r.finished) return;
  }
}
