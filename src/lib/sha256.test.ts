import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { IncrementalSha256 } from "./sha256.js";

test("matches the SHA-256 empty and abc known vectors", () => {
  assert.equal(
    new IncrementalSha256().digestHex(),
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  );
  assert.equal(
    new IncrementalSha256().update(new TextEncoder().encode("abc")).digestHex(),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  );
});

test("hashes streamed chunks across block and padding boundaries", () => {
  const data = Uint8Array.from({ length: 1_000_003 }, (_, index) => index % 251);
  const incremental = new IncrementalSha256();
  for (let offset = 0; offset < data.length; offset += 997) {
    incremental.update(data.subarray(offset, Math.min(offset + 997, data.length)));
  }

  const expected = createHash("sha256").update(data).digest("hex");
  assert.equal(incremental.digestHex(), expected);
});
