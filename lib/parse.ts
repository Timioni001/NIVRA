/** One command per line. A line that ends in a backslash carries on, as in a shell. */
export const commands = (text: string): string[] => text.replace(/\\\n/g, " ").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

/** NAME=VALUE lines. Answers the first line that isn't one as an error. */
export function variables(text: string): { env: Record<string, string>; error?: string } {
  const env: Record<string, string> = {};
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const at = line.indexOf("=");
    const name = line.slice(0, at).trim();
    if (at < 1 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) return { env, error: `"${line.trim().slice(0, 40)}" isn't NAME=VALUE.` };
    env[name] = line.slice(at + 1);
  }
  return { env };
}

/** What an allow list row says, such as "203.0.113.0/24 tcp 443,8443". */
export function rule(text: string): { to: string; protocol?: "tcp" | "udp" | "icmp"; ports?: number[] } | undefined {
  const [to, protocol, ports, ...more] = text.trim().split(/\s+/);
  if (!to || !/^[\da-f:.]+(\/\d{1,3})?$/i.test(to) || more.length || (protocol && !["tcp", "udp", "icmp"].includes(protocol))) return undefined;
  const list = ports?.split(",").map(Number);
  if (list?.some((p) => !Number.isInteger(p) || p < 1 || p > 65_535)) return undefined;
  return { to, ...(protocol ? { protocol: protocol as "tcp" } : {}), ...(list ? { ports: list } : {}) };
}
