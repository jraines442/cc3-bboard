import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  masterKeyFrom,
  openingDecipher,
  sealingCipher,
  unwrapKey,
  wrapKey,
} from "../src/sealing/crypto.js";

const master = masterKeyFrom(randomBytes(32).toString("base64"), "unit");

function seal(plaintext: Buffer, aad: string) {
  const { cipher, dek, iv } = sealingCipher(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return {
    ciphertext,
    iv,
    authTag: cipher.getAuthTag(),
    wrapped: wrapKey(master, dek, aad),
  };
}

function open(
  sealed: ReturnType<typeof seal>,
  aad: string,
  ciphertext = sealed.ciphertext,
) {
  const dek = unwrapKey(master, sealed.wrapped, aad);
  const decipher = openingDecipher(dek, sealed.iv, sealed.authTag, aad);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

describe("envelope encryption", () => {
  const plaintext = Buffer.from("Base bid: $1,234,567.00");

  it("round-trips, and the ciphertext reveals nothing of the plaintext", () => {
    const sealed = seal(plaintext, "sealed/a/b/c");
    expect(sealed.ciphertext.includes(Buffer.from("1,234,567"))).toBe(false);
    expect(open(sealed, "sealed/a/b/c").equals(plaintext)).toBe(true);
  });

  it("rejects a ciphertext with a single flipped bit", () => {
    const sealed = seal(plaintext, "k");
    const tampered = Buffer.from(sealed.ciphertext);
    tampered[3] = (tampered[3] ?? 0) ^ 0x01;
    expect(() => open(sealed, "k", tampered)).toThrow();
  });

  it("binds data and key to the object key, so records can't be swapped", () => {
    const sealed = seal(plaintext, "sealed/one");
    expect(() => open(sealed, "sealed/two")).toThrow();
  });

  it("can't unwrap with a different master key", () => {
    const sealed = seal(plaintext, "k");
    const other = masterKeyFrom(randomBytes(32).toString("base64"), "other");
    expect(() => unwrapKey(other, sealed.wrapped, "k")).toThrow();
  });

  it("refuses master keys that aren't 32 bytes", () => {
    expect(() =>
      masterKeyFrom(Buffer.alloc(16).toString("base64"), "x"),
    ).toThrow();
  });
});
