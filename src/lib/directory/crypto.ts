import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from "node:crypto";
import { gunzipSync } from "node:zlib";
import { env } from "../env";

/*
 * Encryption for the Autotask directory. One 32-byte master key (DIRECTORY_ENCRYPTION_KEY, server
 * env only) is split with HKDF-SHA-256 into independent keys:
 *
 *   import-x25519  X25519 private key. Its public half is shown to admins and given to the export
 *                  tool, so the tool can encrypt a file that only this server can open.
 *   at-rest        AES-256-GCM key for every company/contact value stored in Postgres.
 *   source-id      HMAC-SHA-256 key for matching Autotask ids across imports without storing them.
 *
 * Export file layout (must match tools/autotask-export/export.mjs):
 *   "TTDIR" 0x01 | key id (8) | ephemeral X25519 public key (32) | IV (12) | GCM tag (16) | ciphertext
 * The first 46 bytes are authenticated as AAD. The file key is
 *   HKDF-SHA-256(X25519(eph, recipient), salt = eph_pub ‖ recipient_pub, info = "trantech/directory/file/v1").
 * The plaintext is gzip-compressed JSON.
 */

export const DIRECTORY_KEY_VERSION = 1;
const MAGIC = Buffer.from([0x54, 0x54, 0x44, 0x49, 0x52, 0x01]); // "TTDIR" v1
const HEADER = MAGIC.length + 8 + 32 + 12 + 16;
const AAD_LENGTH = MAGIC.length + 8 + 32;
const PUBLIC_KEY_PREFIX = "ttdk1_";
const FILE_INFO = "trantech/directory/file/v1";
const X25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b656e04220420", "hex");
const MAX_PLAINTEXT = 64 * 1024 * 1024;

/** A readable reason the uploaded file can't be used. Safe to show to staff. */
export class DirectoryFileError extends Error {}

export function directoryConfigured(): boolean {
  return Boolean(env().DIRECTORY_ENCRYPTION_KEY);
}

function subkey(purpose: string): Buffer {
  const master = env().DIRECTORY_ENCRYPTION_KEY;
  if (!master) throw new Error("DIRECTORY_ENCRYPTION_KEY is not set");
  return Buffer.from(hkdfSync("sha256", Buffer.from(master, "base64"), Buffer.alloc(0), `trantech/directory/${purpose}/v${DIRECTORY_KEY_VERSION}`, 32));
}

function importPrivateKey(): KeyObject {
  return createPrivateKey({ key: Buffer.concat([X25519_PKCS8_PREFIX, subkey("import-x25519")]), format: "der", type: "pkcs8" });
}

function rawPublicKey(key: KeyObject): Buffer {
  const jwk = createPublicKey(key).export({ format: "jwk" });
  return Buffer.from(jwk.x as string, "base64url");
}

function keyId(rawPublic: Buffer): Buffer {
  return createHash("sha256").update(rawPublic).digest().subarray(0, 8);
}

/** Public key for the export tool. Not secret: it can only encrypt, never decrypt. */
export function directoryPublicKey(): string {
  return PUBLIC_KEY_PREFIX + rawPublicKey(importPrivateKey()).toString("base64url");
}

/** Decrypts and decompresses an export file. Throws DirectoryFileError with a readable reason. */
export function openDirectoryFile(file: Buffer): unknown {
  if (file.length < HEADER + 1 || !file.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new DirectoryFileError("That isn't a directory export. Upload the .ttdir file the export tool created.");
  }
  const priv = importPrivateKey();
  const recipient = rawPublicKey(priv);
  let o = MAGIC.length;
  const fileKeyId = file.subarray(o, (o += 8));
  const epk = file.subarray(o, (o += 32));
  const iv = file.subarray(o, (o += 12));
  const tag = file.subarray(o, (o += 16));
  const ct = file.subarray(o);
  if (!fileKeyId.equals(keyId(recipient))) {
    throw new DirectoryFileError("This file was encrypted with a different key. Copy the key from this page, export again and upload the new file.");
  }
  let plaintext: Buffer;
  try {
    const shared = diffieHellman({ privateKey: priv, publicKey: createPublicKey({ key: { kty: "OKP", crv: "X25519", x: epk.toString("base64url") }, format: "jwk" }) });
    const key = Buffer.from(hkdfSync("sha256", shared, Buffer.concat([epk, recipient]), FILE_INFO, 32));
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(file.subarray(0, AAD_LENGTH));
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ct), decipher.final()]);
  } catch {
    throw new DirectoryFileError("The file couldn't be decrypted. It may be damaged or altered. Export it again.");
  }
  try {
    return JSON.parse(gunzipSync(plaintext, { maxOutputLength: MAX_PLAINTEXT }).toString("utf8"));
  } catch {
    throw new DirectoryFileError("The file decrypted but its contents aren't readable. Export it again with the current tool.");
  }
}

/** AES-256-GCM for a stored value. `context` (table, row hash, field) is bound as AAD so ciphertexts can't be swapped between rows. */
export function sealValue(value: unknown, context: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subkey("at-rest"), iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ct = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [`d${DIRECTORY_KEY_VERSION}`, iv.toString("base64url"), ct.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
}

export function openValue<T>(payload: string, context: string): T {
  const [version, iv, ct, tag] = payload.split(".");
  if (version !== `d${DIRECTORY_KEY_VERSION}` || !iv || !ct || !tag) throw new Error("Unsupported directory ciphertext");
  const decipher = createDecipheriv("aes-256-gcm", subkey("at-rest"), Buffer.from(iv, "base64url"));
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8")) as T;
}

/** Keyed hash of a source-system id, so imports can be matched without storing the id. */
export function sourceHash(source: "autotask", kind: "company", id: number): Buffer {
  return createHmac("sha256", subkey("source-id")).update(`${source}:${kind}:${id}`).digest();
}
