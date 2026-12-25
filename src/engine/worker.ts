import { hostname } from "node:os";
import { randomBytes } from "node:crypto";
import { clusterOf } from "../control/cluster.ts";
import { AppError } from "../core/errors.ts";
import { log } from "../core/log.ts";
import { db } from "../db/index.ts";
import { InfraError } from "../virtax/errors.ts";
import { branchHandlers } from "./branches.ts";
import { Permanent, sleep, type Handler, type Job } from "./context.ts";
import { environmentHandlers } from "./environments.ts";
import { reconcile } from "./reconcile.ts";

const HANDLERS: Record<string, Handler> = { ...environmentHandlers, ...branchHandlers };

export interface WorkerOptions { concurrency?: number; leaseMs?: number; pollMs?: number; reconcileMs?: number }

/**
 * Runs jobs from the database. A job belongs to one worker for as long as its lease is renewed; when a worker dies the
 * lease runs out and another picks the job up from the state the first one saved.
 */
export class Worker {
  readonly id = `${hostname()}-${process.pid}-${randomBytes(3).toString("hex")}`;
  private readonly o: Required<WorkerOptions>;
  private readonly stopping = new AbortController();
  private readonly running = new Map<string, { abort: AbortController; done: Promise<void> }>();
  private loops: Promise<void>[] = [];

  constructor(options: WorkerOptions = {}) {
    this.o = { concurrency: 8, leaseMs: 45_000, pollMs: 250, reconcileMs: 60_000, ...options };
  }

  start(): void {
    log.info("worker started", { worker: this.id, concurrency: this.o.concurrency });
    this.loops = [this.every(this.o.pollMs, () => this.fill()), this.every(this.o.leaseMs / 3, () => this.renew()), this.every(this.o.reconcileMs, () => reconcile())];
  }

  /** Lets go of every job, so another worker can take them at once. The machines keep running. */
  async stop(): Promise<void> {
    this.stopping.abort();
    for (const r of this.running.values()) r.abort.abort();
    await Promise.all([...this.loops, ...[...this.running.values()].map((r) => r.done)]);
    await db()`delete from worker_heartbeats where worker_id = ${this.id}`;
  }

  /** Drops everything the way a crash would: leases stay behind and run out. For recovery tests. */
  crash(): void {
    this.stopping.abort(new Error("crash"));
    for (const r of this.running.values()) r.abort.abort(new Error("crash"));
  }

  private async every(ms: number, run: () => Promise<unknown>): Promise<void> {
    while (!this.stopping.signal.aborted) {
      try {
        await run();
      } catch (error) {
        log.error("worker loop failed", { error });
      }
      await sleep(ms, this.stopping.signal);
    }
  }

  private async fill(): Promise<void> {
    while (this.running.size < this.o.concurrency && !this.stopping.signal.aborted) {
      const [job] = await db()<Job[]>`
        update jobs set status = 'running', worker_id = ${this.id}, attempts = attempts + 1, lease_until = now() + ${this.o.leaseMs / 1000} * interval '1 second'
        where id = (select id from jobs where (status = 'queued' and run_at <= now()) or (status = 'running' and lease_until < now()) order by run_at for update skip locked limit 1)
        returning *`;
      if (!job) return;
      const abort = new AbortController();
      const done = this.work(job, abort.signal).catch((error) => log.error("job bookkeeping failed", { job: job.id, error })).finally(() => this.running.delete(job.id));
      this.running.set(job.id, { abort, done });
    }
  }

  private async renew(): Promise<void> {
    await db()`insert into worker_heartbeats (worker_id) values (${this.id}) on conflict (worker_id) do update set seen_at = now()`;
    const ids = [...this.running.keys()];
    if (!ids.length) return;
    const kept = await db()<{ id: string }[]>`update jobs set lease_until = now() + ${this.o.leaseMs / 1000} * interval '1 second' where id = any(${ids}) and worker_id = ${this.id} and status = 'running' returning id`;
    for (const id of ids) if (!kept.some((k) => k.id === id)) this.running.get(id)?.abort.abort();
  }

  private async work(job: Job, signal: AbortSignal): Promise<void> {
    const handler = HANDLERS[job.type];
    const mine = db()`id = ${job.id} and worker_id = ${this.id} and status = 'running'`;
    const requeue = (ms: number, options: { counts: boolean; error?: string }) =>
      db()`update jobs set status = 'queued', worker_id = null, lease_until = null, last_error = ${options.error ?? null}, attempts = attempts - ${options.counts ? 0 : 1}, run_at = now() + ${ms / 1000} * interval '1 second' where ${mine}`;
    try {
      if (!handler) throw new Permanent(`Nothing handles jobs of type ${job.type}`);
      const step = await handler.run({ job, orgId: job.org_id, signal, virtax: () => clusterOf(job.org_id) });
      if (step) await requeue(step.again, { counts: false });
      else await db()`update jobs set status = 'done', finished_at = now(), last_error = null where ${mine}`;
    } catch (error) {
      if (signal.aborted) {
        if ((signal.reason as Error | undefined)?.message !== "crash") await requeue(0, { counts: false });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      const disconnected = error instanceof AppError && error.code === "infrastructure_disconnected";
      const hopeless = error instanceof Permanent || (error instanceof InfraError && !error.transient);
      if (!hopeless && job.attempts < job.max_attempts) {
        const ms = Math.min(60_000, disconnected ? 5_000 : 500 * 2 ** job.attempts);
        log.warn("job will be tried again", { job: job.id, type: job.type, subject: job.subject_id, attempt: job.attempts, in_ms: ms, error });
        await requeue(ms, { counts: true, error: message });
        return;
      }
      log.error("job failed", { job: job.id, type: job.type, subject: job.subject_id, error });
      // The job is closed first, so the handler can open the next one for the same subject.
      const closed = await db()`update jobs set status = 'failed', finished_at = now(), last_error = ${message} where ${mine} returning id`;
      if (closed.length) await handler?.failed(job.org_id, job.subject_id, message);
    }
  }
}
