/** What the API sends. Times are ISO 8601 strings. Durations that end in `_ms` are measured, never estimated. */
export type ExecutionStatus = "CREATED" | "QUEUED" | "PROVISIONING" | "READY" | "RUNNING" | "CHECKPOINTING" | "COMPLETED" | "FAILED" | "CANCELLED" | "TIMED_OUT" | "CLEANING" | "CLEANED";
export type Outcome = "COMPLETED" | "FAILED" | "CANCELLED" | "TIMED_OUT";
export type EnvironmentStatus = "CREATED" | "PROVISIONING" | "READY" | "STOPPING" | "STOPPED" | "STARTING" | "CAPTURING" | "FAILED" | "DELETING" | "DELETED";
export type CheckpointStatus = "CAPTURING" | "READY" | "FAILED" | "DELETING" | "DELETED";
export type TemplateStatus = "BUILDING" | "CAPTURING" | "READY" | "FAILED" | "DELETED";
export type Role = "owner" | "admin" | "developer" | "viewer";
export type Timings = Record<string, number>;

export interface Page<T> { data: T[]; next_cursor: string | null }
export interface PageQuery { limit?: number; cursor?: string; project_id?: string }

export interface Me {
  user: { id: string; email: string; name: string };
  organization: { id: string; name: string; max_machines: number; max_cpus: number; max_memory_mb: number; max_timeout_s: number };
  role: Role; organizations: { id: string; name: string; role: Role }[]; project_id: string | null;
}
export interface Quotas { max_machines: number; max_cpus: number; max_memory_mb: number; max_timeout_s: number }

export interface Project { id: string; name: string; description: string; archived_at: string | null; created_at: string; environments: number; executions: number; last_activity_at: string | null }
export interface EgressRule { action: "allow" | "deny"; to: string; protocol?: "tcp" | "udp" | "icmp"; ports?: number[] }
export interface NetworkPolicy { id: string; name: string; mode: "none" | "allowlist" | "open"; rules: EgressRule[]; created_at: string }
export interface SecretInfo { name: string; updated_at: string }
export interface ProjectDetail extends Project { network_policies: NetworkPolicy[]; secrets: SecretInfo[] }

export interface EventRecord { id: number; project_id?: string | null; entity_type: string; entity_id: string; type: string; message: string; data: Record<string, unknown>; at: string }
export interface AuditEvent { id: number; actor_type: "user" | "api_key" | "system"; actor_name: string; action: string; target_type: string | null; target_id: string | null; data: Record<string, unknown>; at: string }

export interface Machine { ref: string; phase: string; worker: string; cpus: number; memoryMb: number; ip?: string }
export interface Environment {
  id: string; project_id: string; project_name: string; name: string; status: EnvironmentStatus; image: string; cpus: number; memory_mb: number; workdir: string; env: Record<string, string>; setup: string[]; file_count: number;
  network_policy_id: string | null; source_checkpoint_id: string | null; fork_group_id: string | null; ttl_at: string | null; machine_ref: string | null; machine: Machine | null; timings: Timings; error: string | null;
  created_at: string; ready_at: string | null; deleted_at: string | null; machine_seconds: number | null;
}
export interface EnvironmentDetail extends Environment {
  network_policy_name: string | null; network_policy_mode: NetworkPolicy["mode"] | null; source_checkpoint_name: string | null;
  checkpoints: { id: string; name: string; origin: string; status: CheckpointStatus; timings: Timings; created_at: string }[]; events: EventRecord[];
}
export interface CommandResult { exit_code: number; stdout: string; stderr: string; duration_ms: number }

export interface Template { id: string; project_id: string; project_name: string; name: string; description: string; created_at: string; version_id: string; version: number; status: TemplateStatus; base_image: string; cpus: number; memory_mb: number; error: string | null; checkpoint_id: string | null; ready_version: number | null }
export interface TemplateVersion { id: string; version: number; status: TemplateStatus; base_image: string; cpus: number; memory_mb: number; workdir: string; env: Record<string, string>; setup: string[]; checkpoint_id: string | null; error: string | null; created_at: string; ready_at: string | null; timings: Timings | null; build_timings: Timings | null }
export interface TemplateDetail { id: string; project_id: string; name: string; description: string; created_at: string; versions: TemplateVersion[]; events: EventRecord[] }

export interface Checkpoint { id: string; project_id: string; project_name: string; name: string; origin: "environment" | "branch" | "template" | "fork"; status: CheckpointStatus; parent_id: string | null; environment_id: string | null; branch_id: string | null; cpus: number; memory_mb: number; timings: Timings; error: string | null; created_at: string; ready_at: string | null }
export interface CheckpointDetail extends Checkpoint {
  parent_name: string | null; environment_name: string | null; branch_label: string | null; execution_id: string | null; machine_ref: string | null; point_ref: string | null; boot_disk_ref: string | null;
  template_version_id: string | null; template_version: number | null; template_name: string | null; template_id: string | null;
  metadata: { image?: string; workdir?: string; env?: Record<string, string>; setup?: string[]; git_commit?: string | null; [key: string]: unknown };
  environments: { id: string; name: string; status: EnvironmentStatus; created_at: string }[]; executions: { id: string; name: string; status: ExecutionStatus; created_at: string }[]; events: EventRecord[];
}
export interface ForkGroup { id: string; project_id: string; project_name: string; name: string; checkpoint_id: string | null; checkpoint_name: string | null; created_at: string; environments: { id: string; name: string; status: EnvironmentStatus }[] }
export interface ForkGroupDetail extends Omit<ForkGroup, "environments"> { checkpoint_status: CheckpointStatus | null; environments: Environment[] }

export type Agent =
  | { kind: "command"; command: string }
  | { kind: "external"; command: string; task_format?: "text" | "json" }
  | { kind: "demo"; playbook: "algorithm" | "memory" | "database" | "profile" }
  | { kind: "model"; provider_id: string; max_steps?: number; check?: string };
export interface Metric { name: string; before?: number; after: number; unit: string }
export interface BranchResult { summary?: string; tests?: { passed: number; failed: number; total: number }; metrics?: Metric[] }
export interface Measured { cpu_seconds?: number; wall_seconds?: number; peak_memory_mb?: number; disk_read_bytes?: number; disk_written_bytes?: number; net_received_bytes?: number; net_sent_bytes?: number }
export interface Branch {
  id: string; execution_id: string; project_id: string; label: string; name: string; task: string; agent: Agent; status: ExecutionStatus; outcome: Outcome | null; cpus: number; memory_mb: number; timeout_s: number;
  attempt: number; max_attempts: number; checkpoint_mode: "never" | "success" | "always"; network_policy_id: string | null; machine_ref: string | null; machine: Machine | null; cancel_requested: boolean; exit_code: number | null;
  result: BranchResult | null; measured: Measured | null; timings: Timings; error: string | null; created_at: string; started_at: string | null; deadline_at: string | null; finished_at: string | null;
  artifact_count: number; log_lines: number; checkpoint_id: string | null;
}
export interface Execution {
  id: string; project_id: string; project_name: string; name: string; status: ExecutionStatus; source_kind: "template" | "environment" | "checkpoint"; source_id: string; source_label: string; checkpoint_id: string | null; parent_execution_id: string | null;
  created_at: string; started_at: string | null; finished_at: string | null; branches: Pick<Branch, "id" | "label" | "name" | "status" | "outcome">[];
}
export interface ExecutionDetail extends Omit<Execution, "branches"> {
  checkpoint_name: string | null; checkpoint_status: CheckpointStatus | null; checkpoint_timings: Timings | null; template_version_id: string | null; parent_execution_name: string | null; created_by: string | null;
  config: { env: Record<string, string>; secrets: string[]; workdir: string; collect_patch: boolean; artifact_paths: string[] };
  branches: Branch[]; events: EventRecord[]; children: { id: string; name: string; status: ExecutionStatus; created_at: string }[];
}
export interface LogLine { seq: number; attempt: number; stream: "stdout" | "stderr" | "system"; line: string; at: string }
export interface Logs { lines: LogLine[]; next: number; finished: boolean }
export interface Artifact { id: string; project_id: string; project_name: string; execution_id: string; execution_name: string; branch_id: string; branch_label: string; attempt: number; path: string; kind: "patch" | "report" | "log" | "file" | "metadata"; size: number; sha256: string; created_at: string }

export interface UsageTotals { machines: number; machine_seconds: number; cpu_seconds_reserved: number; cpu_seconds_used: number | null; memory_gb_seconds: number }
export interface Usage { days: number; totals: UsageTotals; daily: { day: string; machines: number; machine_seconds: number; cpu_seconds_reserved: number }[]; projects: (UsageTotals & { id: string; name: string })[]; now: { machines: number; cpus: number; memory_mb: number }; quotas: Quotas }
export interface VirtaxConnection { source: "organization" | "server" | "none"; endpoint: string | null; status: "connected" | "disconnected" | "unknown"; detail: string | null; checked_at: string | null; cluster: { build: string; workers: number; machines: number; cpus: number; memory: number; memoryUsed: number; pool: number; poolUsed: number } | null }
export interface Overview { virtax: VirtaxConnection; workers: number; counts: { projects: number; environments_ready: number; branches_active: number; checkpoints: number; templates: number; executions: number }; executions: Execution[]; events: EventRecord[]; usage: Usage }

export interface ApiKey { id: string; name: string; prefix: string; role: Role; project_id: string | null; last_used_at: string | null; expires_at: string | null; created_at: string; created_by: string }
export interface Member { id: string; name: string; email: string; role: Role; created_at: string }
export interface Invitation { id: string; email: string; role: Role; expires_at: string }
export interface ModelProvider { id: string; name: string; kind: "anthropic" | "openai-compatible"; base_url: string; model: string; created_at: string }

export interface FileInput { path: string; content: string; encoding?: "utf8" | "base64"; mode?: number }
export interface CreateEnvironment { project_id: string; name: string; image?: string; template_id?: string; checkpoint_id?: string; cpus?: number; memory_mb?: number; workdir?: string; env?: Record<string, string>; setup?: string[]; files?: FileInput[]; network_policy_id?: string | null; ttl_minutes?: number }
export interface CreateTemplate { project_id: string; name: string; description?: string; environment_id?: string; image?: string; cpus?: number; memory_mb?: number; workdir?: string; env?: Record<string, string>; setup?: string[]; files?: FileInput[]; network_policy_id?: string | null }
export type Source = { template_id: string; version?: number } | { environment_id: string } | { checkpoint_id: string };
export interface BranchInput { name: string; task?: string; agent: Agent; timeout_s?: number; max_attempts?: number; checkpoint?: "never" | "success" | "always"; network_policy_id?: string | null }
export interface CreateExecution { project_id: string; name: string; source: Source; branches: BranchInput[]; env?: Record<string, string>; secrets?: string[]; workdir?: string; collect_patch?: boolean; artifact_paths?: string[] }
export interface CreateFork { project_id: string; name: string; source: Source; count?: number; network_policy_id?: string | null; ttl_minutes?: number }
