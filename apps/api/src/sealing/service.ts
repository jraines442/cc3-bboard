import { createHash } from "node:crypto";
import { Transform, type Readable, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { SealedFile } from "@cc3-bboard/contracts";
import type { BidFile } from "@prisma/client";
import { config } from "../config.js";
import { HttpError } from "../http.js";
import { storage } from "../storage.js";
import {
  masterKeyFrom,
  openingDecipher,
  sealingCipher,
  unwrapKey,
  wrapKey,
} from "./crypto.js";

const masterKey = masterKeyFrom(
  config.BID_ENCRYPTION_KEY,
  config.BID_ENCRYPTION_KEY_ID,
);

export const MAX_FILE_BYTES = config.BID_MAX_FILE_MB * 1024 * 1024;
export const UPLOAD_GRACE_MS = config.BID_UPLOAD_GRACE_SECONDS * 1000;

export interface SealResult {
  sizeBytes: number;
  sha256: string;
  keyId: string;
  wrappedKey: Buffer;
  iv: Buffer;
  authTag: Buffer;
}

/**
 * Streams `input` into storage as AES-256-GCM ciphertext while hashing the
 * plaintext. Nothing unencrypted touches disk or the object store.
 */
export async function sealStream(
  input: Readable,
  objectKey: string,
  maxBytes = MAX_FILE_BYTES,
): Promise<SealResult> {
  const { cipher, dek, iv } = sealingCipher(objectKey);
  const hash = createHash("sha256");
  let sizeBytes = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      sizeBytes += chunk.length;
      if (sizeBytes > maxBytes) {
        done(
          new HttpError(
            413,
            `Files are limited to ${config.BID_MAX_FILE_MB} MB`,
          ),
        );
        return;
      }
      hash.update(chunk);
      done(null, chunk);
    },
  });

  try {
    const results = await Promise.allSettled([
      pipeline(input, meter, cipher),
      storage.put(objectKey, cipher, "application/octet-stream"),
    ]);
    const failures = results.flatMap((r) =>
      r.status === "rejected" ? [r.reason as unknown] : [],
    );
    // Prefer the error that explains why (size limit) over the knock-on abort.
    const failure = failures.find((e) => e instanceof HttpError) ?? failures[0];
    if (failure !== undefined) throw failure;
    if (sizeBytes === 0) throw new HttpError(400, "The file is empty");

    return {
      sizeBytes,
      sha256: hash.digest("hex"),
      keyId: masterKey.id,
      wrappedKey: wrapKey(masterKey, dek, objectKey),
      iv,
      authTag: cipher.getAuthTag(),
    };
  } finally {
    dek.fill(0);
  }
}

/** Decrypts a sealed file into `out`. Fails (and destroys `out`) if the ciphertext was altered. */
export async function openInto(
  file: Pick<BidFile, "objectKey" | "keyId" | "wrappedKey" | "iv" | "authTag">,
  out: Writable,
) {
  if (file.keyId !== masterKey.id)
    throw new Error(`Sealed with unknown master key "${file.keyId}"`);
  const dek = unwrapKey(
    masterKey,
    Buffer.from(file.wrappedKey),
    file.objectKey,
  );
  try {
    const decipher = openingDecipher(
      dek,
      Buffer.from(file.iv),
      Buffer.from(file.authTag),
      file.objectKey,
    );
    await pipeline(await storage.get(file.objectKey), decipher, out);
  } finally {
    dek.fill(0);
  }
}

/** Best-effort removal; a leftover ciphertext is unreadable without its wrapped key. */
export async function discard(objectKey: string) {
  try {
    await storage.delete(objectKey);
  } catch (error) {
    console.warn(`Could not delete ${objectKey}`, error);
  }
}

export const toSealedFile = (f: BidFile): SealedFile => ({
  id: f.id,
  name: f.originalName,
  sizeBytes: Number(f.sizeBytes),
  sha256: f.sha256,
  sealedAt: f.createdAt.toISOString(),
});

export const receiptFor = (submissionId: string) =>
  `SB-${submissionId.slice(-8).toUpperCase()}`;

/** Strips paths and control characters from a client-supplied file name. */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f"]/g, "").trim();
  return clean.slice(0, 200) || "bid-file";
}
