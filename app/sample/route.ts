import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const ROOT = path.join(process.cwd(), "demo", "app");

/** The sample app in this repository, ready for the template form. */
export async function GET(): Promise<Response> {
  const names = (await readdir(ROOT, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && /\.(py|md)$/.test(e.name));
  const files = await Promise.all(names.map(async (e) => { const from = path.join(e.parentPath, e.name); return { path: path.posix.join("/workspace", path.relative(ROOT, from)), content: await readFile(from, "utf8") }; }));
  return Response.json({ image: process.env.NIVRA_DEMO_IMAGE || "docker.io/library/python:3.13-slim-bookworm", files, setup: ["python3 seed.py", "python3 -m unittest"] });
}
