type Fields = Record<string, unknown>;
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 } as const;
const least = LEVELS[(process.env.NIVRA_LOG_LEVEL as keyof typeof LEVELS) ?? "info"] ?? 20;

const HIDDEN = /key|token|secret|password|authorization/i;
const clean = (fields: Fields): Fields => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, HIDDEN.test(k) ? "[hidden]" : v instanceof Error ? { name: v.name, message: v.message } : v]));

function write(level: keyof typeof LEVELS, msg: string, fields: Fields = {}): void {
  if (LEVELS[level] < least) return;
  const line = JSON.stringify({ at: new Date().toISOString(), level, msg, ...clean(fields) });
  (level === "error" ? process.stderr : process.stdout).write(line + "\n");
}

/** One JSON object per line. Fields that look like credentials are hidden. */
export const log = {
  debug: (msg: string, fields?: Fields) => write("debug", msg, fields),
  info: (msg: string, fields?: Fields) => write("info", msg, fields),
  warn: (msg: string, fields?: Fields) => write("warn", msg, fields),
  error: (msg: string, fields?: Fields) => write("error", msg, fields),
};
