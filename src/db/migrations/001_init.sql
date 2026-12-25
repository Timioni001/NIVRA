-- NIVRA control-plane schema. Every tenant row carries org_id or reaches it through project_id.

create table users (
  id text primary key,
  email text not null unique check (email = lower(email)),
  name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table organizations (
  id text primary key,
  name text not null,
  max_machines int not null default 16 check (max_machines > 0),
  max_cpus int not null default 32 check (max_cpus > 0),
  max_memory_mb int not null default 65536 check (max_memory_mb > 0),
  max_timeout_s int not null default 7200 check (max_timeout_s > 0),
  created_at timestamptz not null default now()
);

create table memberships (
  org_id text not null references organizations on delete cascade,
  user_id text not null references users on delete cascade,
  role text not null check (role in ('owner','admin','developer','viewer')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);

create table invitations (
  id text primary key,
  org_id text not null references organizations on delete cascade,
  email text not null,
  role text not null check (role in ('admin','developer','viewer')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_by text references users on delete set null,
  created_at timestamptz not null default now()
);

create table sessions (
  token_hash text primary key,
  user_id text not null references users on delete cascade,
  org_id text not null references organizations on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table api_keys (
  id text primary key,
  org_id text not null references organizations on delete cascade,
  user_id text not null references users on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  role text not null check (role in ('admin','developer','viewer')),
  project_id text,
  last_used_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table projects (
  id text primary key,
  org_id text not null references organizations on delete cascade,
  name text not null,
  description text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (org_id, name)
);
alter table api_keys add foreign key (project_id) references projects on delete cascade;

create table project_secrets (
  project_id text not null references projects on delete cascade,
  name text not null,
  value_enc text not null,
  updated_at timestamptz not null default now(),
  primary key (project_id, name)
);

create table network_policies (
  id text primary key,
  project_id text not null references projects on delete cascade,
  name text not null,
  mode text not null check (mode in ('none','allowlist','open')),
  rules jsonb not null default '[]',
  created_at timestamptz not null default now(),
  unique (project_id, name)
);

create table virtax_connections (
  org_id text primary key references organizations on delete cascade,
  endpoint text not null,
  api_key_enc text not null,
  status text not null default 'unknown' check (status in ('unknown','connected','disconnected')),
  detail text,
  build text,
  totals jsonb,
  checked_at timestamptz,
  updated_at timestamptz not null default now()
);

create table model_providers (
  id text primary key,
  org_id text not null references organizations on delete cascade,
  name text not null,
  kind text not null check (kind in ('anthropic','openai-compatible')),
  base_url text not null,
  model text not null,
  key_enc text not null,
  created_at timestamptz not null default now(),
  unique (org_id, name)
);

create table checkpoints (
  id text primary key,
  project_id text not null references projects on delete cascade,
  name text not null,
  origin text not null check (origin in ('environment','branch','template','fork')),
  status text not null default 'CAPTURING' check (status in ('CAPTURING','READY','FAILED','DELETING','DELETED')),
  parent_id text references checkpoints on delete set null,
  environment_id text,
  branch_id text,
  machine_ref text,
  point_ref text,
  boot_disk_ref text,
  template_version_id text,
  cpus int not null,
  memory_mb int not null,
  metadata jsonb not null default '{}',
  timings jsonb not null default '{}',
  error text,
  created_by text references users on delete set null,
  created_at timestamptz not null default now(),
  ready_at timestamptz
);

create table templates (
  id text primary key,
  project_id text not null references projects on delete cascade,
  name text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index templates_name on templates (project_id, name) where deleted_at is null;

create table template_versions (
  id text primary key,
  template_id text not null references templates on delete cascade,
  version int not null,
  status text not null default 'BUILDING' check (status in ('BUILDING','CAPTURING','READY','FAILED','DELETED')),
  base_image text not null,
  cpus int not null,
  memory_mb int not null,
  workdir text not null,
  env jsonb not null default '{}',
  setup jsonb not null default '[]',
  network_policy_id text references network_policies on delete set null,
  source_environment_id text,
  checkpoint_id text references checkpoints on delete set null,
  error text,
  created_by text references users on delete set null,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  unique (template_id, version)
);

create table fork_groups (
  id text primary key,
  project_id text not null references projects on delete cascade,
  name text not null,
  checkpoint_id text references checkpoints on delete set null,
  created_by text references users on delete set null,
  created_at timestamptz not null default now()
);

create table environments (
  id text primary key,
  project_id text not null references projects on delete cascade,
  name text not null,
  status text not null default 'CREATED' check (status in ('CREATED','PROVISIONING','READY','STOPPING','STOPPED','STARTING','CAPTURING','FAILED','DELETING','DELETED')),
  image text not null,
  cpus int not null,
  memory_mb int not null,
  workdir text not null default '/workspace',
  env jsonb not null default '{}',
  setup jsonb not null default '[]',
  setup_done boolean not null default false,
  files jsonb not null default '[]',
  network_policy_id text references network_policies on delete set null,
  source_checkpoint_id text references checkpoints on delete set null,
  fork_group_id text references fork_groups on delete set null,
  build_version_id text,
  ttl_at timestamptz,
  machine_ref text,
  machine jsonb,
  timings jsonb not null default '{}',
  error text,
  created_by text references users on delete set null,
  created_at timestamptz not null default now(),
  ready_at timestamptz,
  deleted_at timestamptz
);

create table executions (
  id text primary key,
  project_id text not null references projects on delete cascade,
  name text not null,
  status text not null default 'CREATED' check (status in ('CREATED','QUEUED','PROVISIONING','READY','RUNNING','CHECKPOINTING','COMPLETED','FAILED','CANCELLED','TIMED_OUT','CLEANING','CLEANED')),
  source_kind text not null check (source_kind in ('template','environment','checkpoint')),
  source_id text not null,
  source_label text not null,
  checkpoint_id text references checkpoints on delete set null,
  template_version_id text references template_versions on delete set null,
  parent_execution_id text references executions on delete set null,
  config jsonb not null,
  timings jsonb not null default '{}',
  error text,
  created_by text references users on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table execution_branches (
  id text primary key,
  execution_id text not null references executions on delete cascade,
  project_id text not null references projects on delete cascade,
  label text not null,
  name text not null,
  task text not null default '',
  agent jsonb not null,
  status text not null default 'CREATED' check (status in ('CREATED','QUEUED','PROVISIONING','READY','RUNNING','CHECKPOINTING','COMPLETED','FAILED','CANCELLED','TIMED_OUT','CLEANING','CLEANED')),
  outcome text check (outcome in ('COMPLETED','FAILED','CANCELLED','TIMED_OUT')),
  cpus int not null,
  memory_mb int not null,
  timeout_s int not null,
  max_attempts int not null default 1,
  attempt int not null default 1,
  checkpoint_mode text not null default 'never' check (checkpoint_mode in ('never','success','always')),
  network_policy_id text references network_policies on delete set null,
  machine_ref text,
  machine jsonb,
  agent_state jsonb,
  offsets jsonb not null default '{"out":0,"err":0}',
  cancel_requested boolean not null default false,
  exit_code int,
  result jsonb,
  measured jsonb,
  timings jsonb not null default '{}',
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  deadline_at timestamptz,
  finished_at timestamptz,
  unique (execution_id, label)
);

create table virtax_resources (
  id text primary key,
  org_id text not null references organizations on delete cascade,
  project_id text not null references projects on delete cascade,
  kind text not null check (kind in ('machine','disk','network','point')),
  ref text not null,
  op_key text not null,
  owner_type text not null check (owner_type in ('environment','branch','checkpoint')),
  owner_id text not null,
  state text not null default 'active' check (state in ('active','removed','missing')),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (org_id, ref)
);
create index virtax_resources_owner on virtax_resources (owner_type, owner_id) where state = 'active';

create table events (
  id bigserial primary key,
  org_id text not null references organizations on delete cascade,
  project_id text references projects on delete cascade,
  entity_type text not null,
  entity_id text not null,
  type text not null,
  message text not null,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index events_entity on events (entity_type, entity_id, id);
create index events_org on events (org_id, id desc);

create table execution_logs (
  branch_id text not null references execution_branches on delete cascade,
  seq bigint not null,
  attempt int not null default 1,
  stream text not null check (stream in ('stdout','stderr','system')),
  line text not null,
  at timestamptz not null default now(),
  primary key (branch_id, seq)
);

create table artifacts (
  id text primary key,
  project_id text not null references projects on delete cascade,
  execution_id text not null references executions on delete cascade,
  branch_id text not null references execution_branches on delete cascade,
  attempt int not null default 1,
  path text not null,
  kind text not null check (kind in ('patch','report','log','file','metadata')),
  size bigint not null,
  sha256 text not null,
  storage_key text not null,
  created_at timestamptz not null default now(),
  unique (branch_id, attempt, path)
);

create table resource_usage (
  id text primary key,
  org_id text not null references organizations on delete cascade,
  project_id text not null references projects on delete cascade,
  owner_type text not null check (owner_type in ('environment','branch')),
  owner_id text not null,
  cpus int not null,
  memory_mb int not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  cpu_seconds double precision,
  peak_memory_mb double precision
);
create index usage_open on resource_usage (org_id) where ended_at is null;

create table audit_events (
  id bigserial primary key,
  org_id text not null references organizations on delete cascade,
  actor_type text not null check (actor_type in ('user','api_key','system')),
  actor_id text,
  actor_name text not null,
  action text not null,
  target_type text,
  target_id text,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index audit_org on audit_events (org_id, id desc);

create table jobs (
  id text primary key,
  org_id text not null references organizations on delete cascade,
  type text not null,
  subject_id text not null,
  payload jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  attempts int not null default 0,
  max_attempts int not null default 5,
  run_at timestamptz not null default now(),
  lease_until timestamptz,
  worker_id text,
  last_error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create unique index jobs_one_open on jobs (type, subject_id) where status in ('queued','running');
create index jobs_ready on jobs (run_at) where status = 'queued';

create table idempotency_keys (
  org_id text not null references organizations on delete cascade,
  key text not null,
  request_hash text not null,
  status int,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (org_id, key)
);

create table rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null,
  primary key (bucket, window_start)
);

create table worker_heartbeats (
  worker_id text primary key,
  started_at timestamptz not null default now(),
  seen_at timestamptz not null default now()
);

create index environments_project on environments (project_id, created_at desc);
create index executions_project on executions (project_id, created_at desc);
create index branches_execution on execution_branches (execution_id);
create index checkpoints_project on checkpoints (project_id, created_at desc);
create index artifacts_project on artifacts (project_id, created_at desc);
