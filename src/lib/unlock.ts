/**
 * The editing key (a GitHub token) is stored in the public site only in locked form. The teacher's password unlocks it in the
 * browser. The lock is AES-256-GCM with a key derived from the password by PBKDF2-SHA256 with many rounds.
 *
 * What this protects, and what it does not: anyone can download the locked copy and try passwords on their own computer, as many
 * as they like. A long, unusual password makes that impractical. A short or guessable one does not.
 */

export interface UnlockFile {
  version: 1;
  /** PBKDF2 rounds. More rounds make each password guess slower, for the teacher and for an attacker. */
  iterations: number;
  salt: string;
  iv: string;
  data: string;
}

/** Before the key is locked in, the file only says it is not set up. */
export type UnlockData = UnlockFile | { version: 1; configured: false };

export const DEFAULT_ITERATIONS = 600_000;
const CONTEXT = new TextEncoder().encode("sookta-tracker editing key v1");

export class UnlockError extends Error {
  constructor(message: string, readonly kind: "wrong" | "unset") {
    super(message);
  }
}

const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Locks `token` with `password`. Every call uses a fresh random salt and nonce. */
export async function lockKey(password: string, token: string, iterations = DEFAULT_ITERATIONS): Promise<UnlockFile> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt, iterations);
  const data = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: CONTEXT as BufferSource },
    key,
    new TextEncoder().encode(token),
  );
  return { version: 1, iterations, salt: toB64(salt), iv: toB64(iv), data: toB64(new Uint8Array(data)) };
}

/** Returns the editing key, or throws UnlockError. A wrong password and a damaged file look the same on purpose. */
export async function unlockKey(file: UnlockData, password: string): Promise<string> {
  if (!("data" in file)) throw new UnlockError("Editing is not set up on this site yet.", "unset");
  try {
    const key = await derive(password, fromB64(file.salt), file.iterations);
    const plain = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(file.iv) as BufferSource, additionalData: CONTEXT as BufferSource },
      key,
      fromB64(file.data) as BufferSource,
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new UnlockError("That password is not right.", "wrong");
  }
}
