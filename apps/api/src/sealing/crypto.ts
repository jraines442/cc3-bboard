import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  type CipherGCM,
  type DecipherGCM,
} from "node:crypto";

/**
 * Envelope encryption for sealed bids.
 *
 * Each file gets a fresh 256-bit data key (DEK) and is encrypted with
 * AES-256-GCM. The DEK is then encrypted ("wrapped") with the server's master
 * key (KEK). Storage only ever holds ciphertext; the database holds the wrapped
 * DEK. Both layers use the object key as additional authenticated data, so a
 * ciphertext or wrapped key moved to another record fails to decrypt.
 */

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface MasterKey {
  id: string;
  key: Buffer;
}

export function masterKeyFrom(base64: string, id: string): MasterKey {
  const key = Buffer.from(base64, "base64");
  if (key.length !== 32) throw new Error("Master key must be 32 bytes");
  return { id, key };
}

/** Wrapped form: iv (12) | tag (16) | ciphertext (32). */
export function wrapKey(master: MasterKey, dek: Buffer, aad: string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, master.key, iv);
  cipher.setAAD(Buffer.from(aad));
  const body = Buffer.concat([cipher.update(dek), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function unwrapKey(
  master: MasterKey,
  wrapped: Buffer,
  aad: string,
): Buffer {
  const iv = wrapped.subarray(0, IV_BYTES);
  const tag = wrapped.subarray(IV_BYTES, IV_BYTES + TAG_BYTES);
  const body = wrapped.subarray(IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv(ALGORITHM, master.key, iv);
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

export interface SealingCipher {
  cipher: CipherGCM;
  dek: Buffer;
  iv: Buffer;
}

/** A streaming cipher for one file; read `cipher.getAuthTag()` after it ends. */
export function sealingCipher(aad: string): SealingCipher {
  const dek = randomBytes(32);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, dek, iv);
  cipher.setAAD(Buffer.from(aad));
  return { cipher, dek, iv };
}

/** A streaming decipher; it errors at the end if a single byte was altered. */
export function openingDecipher(
  dek: Buffer,
  iv: Buffer,
  authTag: Buffer,
  aad: string,
): DecipherGCM {
  const decipher = createDecipheriv(ALGORITHM, dek, iv);
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(authTag);
  return decipher;
}
