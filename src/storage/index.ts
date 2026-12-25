import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** Where artifacts live. Keys are made by NIVRA from ids alone, never from a path a guest chose. */
export interface ArtifactStore {
  put(key: string, data: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array | undefined>;
  remove(key: string): Promise<void>;
}

const KEY = /^[a-z0-9_]+(\/[a-z0-9_]+)*$/;
const checked = (key: string): string => {
  if (!KEY.test(key)) throw new Error("An artifact key has characters it can't have");
  return key;
};

class FileStore implements ArtifactStore {
  private readonly root: string;
  constructor(root: string) { this.root = path.resolve(/* turbopackIgnore: true */ root); }
  private at(key: string) { return path.join(this.root, checked(key)); }
  async put(key: string, data: Uint8Array) {
    const to = this.at(key);
    await mkdir(path.dirname(to), { recursive: true, mode: 0o700 });
    await writeFile(`${to}.part`, data, { mode: 0o600 });
    await rename(`${to}.part`, to);
  }
  async get(key: string) {
    try { return await readFile(this.at(key)); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  }
  async remove(key: string) { await rm(this.at(key), { force: true }); }
}

interface S3Options { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string }

/** Three S3 calls signed with Signature Version 4, path-style, so any S3-compatible store works without its SDK. */
class S3Store implements ArtifactStore {
  private readonly o: S3Options;
  constructor(o: S3Options) { this.o = o; }

  private async send(method: "PUT" | "GET" | "DELETE", key: string, body?: Uint8Array): Promise<Response> {
    const url = new URL(`${this.o.endpoint.replace(/\/$/, "")}/${this.o.bucket}/${checked(key)}`);
    const now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const day = now.slice(0, 8);
    const hash = createHash("sha256").update(body ?? "").digest("hex");
    const headers: Record<string, string> = { host: url.host, "x-amz-content-sha256": hash, "x-amz-date": now };
    const names = Object.keys(headers).sort();
    const canonical = [method, url.pathname, "", ...names.map((n) => `${n}:${headers[n]}`), "", names.join(";"), hash].join("\n");
    const scope = `${day}/${this.o.region}/s3/aws4_request`;
    const toSign = ["AWS4-HMAC-SHA256", now, scope, createHash("sha256").update(canonical).digest("hex")].join("\n");
    const k = [day, this.o.region, "s3", "aws4_request"].reduce<Buffer | string>((acc, part) => createHmac("sha256", acc).update(part).digest(), `AWS4${this.o.secretAccessKey}`);
    const signature = createHmac("sha256", k).update(toSign).digest("hex");
    // fetch sets the host header itself.
    const sent = Object.fromEntries(Object.entries(headers).filter(([n]) => n !== "host"));
    return fetch(url, { method, body: body as BodyInit | undefined, signal: AbortSignal.timeout(60_000), headers: { ...sent, authorization: `AWS4-HMAC-SHA256 Credential=${this.o.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}` } });
  }
  async put(key: string, data: Uint8Array) {
    const r = await this.send("PUT", key, data);
    if (!r.ok) throw new Error(`The object store refused an upload (${r.status})`);
  }
  async get(key: string) {
    const r = await this.send("GET", key);
    if (r.status === 404) return undefined;
    if (!r.ok) throw new Error(`The object store refused a download (${r.status})`);
    return new Uint8Array(await r.arrayBuffer());
  }
  async remove(key: string) {
    const r = await this.send("DELETE", key);
    if (!r.ok && r.status !== 404) throw new Error(`The object store refused a removal (${r.status})`);
  }
}

let made: ArtifactStore | undefined;
export function artifactStore(): ArtifactStore {
  if (made) return made;
  if (process.env.NIVRA_ARTIFACT_STORE !== "s3") return (made = new FileStore(process.env.NIVRA_ARTIFACT_DIR ?? ".data/artifacts"));
  const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(`${name} is not set, and NIVRA_ARTIFACT_STORE is s3`); return v; };
  return (made = new S3Store({ endpoint: need("S3_ENDPOINT"), region: need("S3_REGION"), bucket: need("S3_BUCKET"), accessKeyId: need("S3_ACCESS_KEY_ID"), secretAccessKey: need("S3_SECRET_ACCESS_KEY") }));
}
