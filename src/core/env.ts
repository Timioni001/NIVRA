import { existsSync } from "node:fs";

/** Reads .env for processes Next.js does not start (worker, migrate, demo). Values already set win. */
export function loadEnv(): void {
  for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
}
