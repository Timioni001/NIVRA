import postgres from "postgres";

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;
/** A connection or an open transaction: every repository call takes either. */
export type Db = Sql | Tx;

const globalForDb = globalThis as unknown as { nivraSql?: Sql };

/** The process-wide pool. Kept on globalThis so Next.js hot reload does not open a new pool per edit. */
export function db(): Sql {
  if (!globalForDb.nivraSql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
    globalForDb.nivraSql = postgres(url, {
      max: Number(process.env.NIVRA_DB_POOL ?? 12),
      idle_timeout: 30,
      connect_timeout: 10,
      onnotice: () => {},
      types: { bigint: { to: 20, from: [20], parse: (v: string) => Number(v), serialize: (v: number) => String(v) } },
    });
  }
  return globalForDb.nivraSql;
}

export async function closeDb(): Promise<void> {
  await globalForDb.nivraSql?.end({ timeout: 5 });
  globalForDb.nivraSql = undefined;
}

/** A typed JSON parameter. postgres.js wants its own JSON type, which plain interfaces do not satisfy. */
export const json = (value: unknown) => db().json(value as postgres.JSONValue);
