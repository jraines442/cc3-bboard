import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { sha256File } from "./fileChecksum.js";

test("computes a file checksum from bounded slices", async () => {
  const bytes = Uint8Array.from({ length: 1_000_003 }, (_, index) => index % 251);
  const file = new Blob([bytes]);
  const expected = createHash("sha256").update(bytes).digest("hex");

  assert.equal(await sha256File(file, 997), expected);
});

test("rejects invalid checksum chunk sizes", async () => {
  await assert.rejects(sha256File(new Blob(["content"]), 0), RangeError);
});
