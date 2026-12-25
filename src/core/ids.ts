import { randomBytes } from "node:crypto";

export type IdKind = "usr" | "org" | "inv" | "key" | "prj" | "pol" | "mdl" | "env" | "tpl" | "tpv" | "frk" | "exe" | "brn" | "cpt" | "art" | "res" | "usg" | "job";

const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

/** A prefixed id that sorts by creation time: 9 characters of milliseconds, then 80 random bits. */
export function newId(kind: IdKind): string {
  let time = Date.now();
  let head = "";
  for (let i = 0; i < 9; i++) {
    head = ALPHABET[time % 32] + head;
    time = Math.floor(time / 32);
  }
  const tail = Array.from(randomBytes(16), (b) => ALPHABET[b % 32]).join("");
  return `${kind}_${head}${tail}`;
}
