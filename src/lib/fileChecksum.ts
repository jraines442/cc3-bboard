import { IncrementalSha256 } from "./sha256.js";

export async function sha256File(
  file: Blob,
  chunkSize = 10 * 1024 * 1024
): Promise<string> {
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1) {
    throw new RangeError("Checksum chunk size must be a positive safe integer");
  }

  const hash = new IncrementalSha256();
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    const bytes = await file
      .slice(offset, Math.min(offset + chunkSize, file.size))
      .arrayBuffer();
    hash.update(new Uint8Array(bytes));
  }
  return hash.digestHex();
}
