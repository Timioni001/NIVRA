/** NIVRA as it runs in production, on a fresh database, for the browser tests. */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import postgres from "postgres";

const base = process.env.TEST_DATABASE_URL ?? "postgres://nivra:nivra@127.0.0.1:5432/nivra_test";
const url = new URL(base);
url.pathname = "/nivra_e2e";
const admin = postgres(base, { max: 1, onnotice: () => {} });
await admin.unsafe("drop database if exists nivra_e2e with (force)");
await admin.unsafe("create database nivra_e2e");
await admin.end();
const env = { ...process.env, DATABASE_URL: url.href, NIVRA_SECRET: randomBytes(32).toString("base64"), NIVRA_URL: "http://localhost:3100", NIVRA_ARTIFACT_DIR: ".data/e2e", NIVRA_LOG_LEVEL: "warn", NIVRA_SIGNUPS: "open", VIRTAX_API: process.env.VIRTAX_API ?? "", VIRTAX_API_KEY: process.env.VIRTAX_API_KEY ?? "" };
const run = (args: string[]) => spawn(process.execPath, args, { env, stdio: "inherit" });
await new Promise((done) => run(["--import", "tsx", "src/db/migrate.ts"]).on("exit", done));
const parts = [run(["node_modules/next/dist/bin/next", "start", "-p", "3100"]), run(["--import", "tsx", "src/engine/main.ts"])];
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => { for (const p of parts) p.kill("SIGTERM"); });
await Promise.all(parts.map((p) => new Promise((done) => p.on("exit", done))));
