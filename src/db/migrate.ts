import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { closeDb, db } from "./index.ts";
import { loadEnv } from "../core/env.ts";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

/** Applies every migration that has not run yet, one transaction each, under an advisory lock. */
export async function migrate(): Promise<string[]> {
  const sql = db();
  const applied: string[] = [];
  await sql`create table if not exists schema_migrations (name text primary key, at timestamptz not null default now())`;
  for (const file of (await readdir(DIR)).filter((f) => f.endsWith(".sql")).sort()) {
    const text = await readFile(path.join(DIR, file), "utf8");
    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(727401)`;
      const [done] = await tx`select 1 from schema_migrations where name = ${file}`;
      if (done) return;
      await tx.unsafe(text);
      await tx`insert into schema_migrations (name) values (${file})`;
      applied.push(file);
    });
  }
  return applied;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  loadEnv();
  const applied = await migrate();
  console.log(applied.length ? `Applied ${applied.join(", ")}` : "The database is up to date");
  await closeDb();
}
