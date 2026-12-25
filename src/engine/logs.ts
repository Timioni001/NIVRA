import { db, json } from "../db/index.ts";

export type Stream = "stdout" | "stderr" | "system";
const MAX_LINE = 16_384;
const MAX_LINES = 200_000;

/**
 * Stores a branch's output. A guest stream is read by byte offset, and the offset is saved in the same transaction as
 * the lines it covers, so a worker that dies loses nothing and repeats nothing.
 */
export class LogWriter {
  private readonly branchId: string;
  private readonly attempt: number;
  private seq: number;
  private readonly offsets: { out: number; err: number };
  private readonly rest = { out: Buffer.alloc(0), err: Buffer.alloc(0) };
  private lines: { stream: Stream; line: string }[] = [];
  private chain: Promise<void> = Promise.resolve();

  private constructor(branchId: string, attempt: number, seq: number, offsets: { out: number; err: number }) {
    this.branchId = branchId;
    this.attempt = attempt;
    this.seq = seq;
    this.offsets = { ...offsets };
  }

  static async open(branchId: string, attempt: number, offsets: { out: number; err: number }): Promise<LogWriter> {
    const [last] = await db()<{ seq: number }[]>`select coalesce(max(seq), 0)::int as seq from execution_logs where branch_id = ${branchId}`;
    return new LogWriter(branchId, attempt, last!.seq, offsets);
  }

  /** Where the next read starts: after the last complete line that is stored. */
  position(): { out: number; err: number } { return { ...this.offsets }; }

  /** Forgets bytes that were read but are not stored, before the stream is read again from `position()`. */
  rewind(): void {
    this.rest.out = Buffer.alloc(0);
    this.rest.err = Buffer.alloc(0);
  }

  /** Takes raw bytes of a guest stream. Only whole lines are stored until `end` is set. */
  bytes(which: "out" | "err", chunk: Uint8Array, end = false): void {
    let buffer = Buffer.concat([this.rest[which], chunk]);
    for (;;) {
      let cut = buffer.indexOf(10);
      let skip = 1;
      if (cut < 0 || cut > MAX_LINE) {
        if (buffer.length > MAX_LINE) { cut = MAX_LINE; skip = 0; }
        else if (end && buffer.length) { cut = buffer.length; skip = 0; }
        else break;
      }
      this.lines.push({ stream: which === "out" ? "stdout" : "stderr", line: buffer.subarray(0, cut).toString("utf8") });
      this.offsets[which] += cut + skip;
      buffer = buffer.subarray(cut + skip);
    }
    this.rest[which] = buffer;
  }

  text(stream: Stream, text: string): void {
    for (const line of text.replace(/\n$/, "").split("\n")) this.lines.push({ stream, line: line.slice(0, MAX_LINE) });
  }

  flush(): Promise<void> {
    this.chain = this.chain.then(async () => {
      if (!this.lines.length) return;
      const taken = this.lines;
      this.lines = [];
      const rows = taken.map((l) => ({ branch_id: this.branchId, seq: ++this.seq, attempt: this.attempt, stream: l.stream, line: l.line.replaceAll("\0", "").replace(/\r$/, "") }))
        .filter((r) => r.seq <= MAX_LINES).map((r) => (r.seq === MAX_LINES ? { ...r, stream: "system" as const, line: "This branch wrote more lines than NIVRA stores. The full output is in its artifacts." } : r));
      const offsets = { ...this.offsets };
      await db().begin(async (tx) => {
        for (let i = 0; i < rows.length; i += 1000) await tx`insert into execution_logs ${tx(rows.slice(i, i + 1000))}`;
        await tx`update execution_branches set offsets = ${json(offsets)} where id = ${this.branchId}`;
      });
    });
    return this.chain;
  }
}
