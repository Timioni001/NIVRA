import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, length: number, options: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function masterKey(): Buffer {
  const text = process.env.NIVRA_SECRET;
  if (!text) throw new Error("NIVRA_SECRET is not set. Make one with: openssl rand -base64 32");
  const key = Buffer.from(text, "base64");
  if (key.length !== 32) throw new Error("NIVRA_SECRET must be 32 bytes of base64. Make one with: openssl rand -base64 32");
  return key;
}

/** AES-256-GCM. `context` is bound to the ciphertext, so a value copied to another row does not decrypt. */
export function seal(plain: string, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), body.toString("base64")].join(".");
}

export function unseal(sealed: string, context: string): string {
  const [version, iv, tag, body] = sealed.split(".");
  if (version !== "v1" || !iv || !tag || body === undefined) throw new Error("A stored secret has an unknown format");
  const decipher = createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(iv, "base64"));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64")), decipher.final()]).toString("utf8");
}

export const sha256 = (value: string | Uint8Array): string => createHash("sha256").update(value).digest("hex");

/** A bearer secret with 256 random bits. Only its hash is stored. */
export function newToken(prefix: string): { token: string; hash: string } {
  const token = `${prefix}_${randomBytes(32).toString("base64url")}`;
  return { token, hash: sha256(token) };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt.${salt.toString("base64")}.${(await scrypt(password, salt, 32, COST)).toString("base64")}`;
}

const DUMMY = `scrypt.${Buffer.alloc(16).toString("base64")}.${Buffer.alloc(32).toString("base64")}`;

/** Takes the same time whether or not the account exists. */
export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [, salt, hash] = (stored ?? DUMMY).split(".");
  const got = await scrypt(password, Buffer.from(salt!, "base64"), 32, COST);
  return timingSafeEqual(got, Buffer.from(hash!, "base64")) && stored !== undefined;
}
