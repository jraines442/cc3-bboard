import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { PART_SIZE_BYTES, SUBMISSION_GRACE_MS } from "../config.js";
import { MultipartUploadService, UploadError } from "./service.js";
import type {
  CompletedPart,
  MultipartStorage,
  MultipartUploadRecord,
  SolicitationRecord,
  UploadRepository
} from "./types.js";

process.env.JWT_SECRET ??= "test-signing-secret-that-is-at-least-32-bytes";

class FakeRepository implements UploadRepository {
  readonly solicitation: SolicitationRecord = {
    id: randomUUID(),
    dueDate: new Date("2030-01-01T12:00:00.000Z")
  };
  upload?: MultipartUploadRecord;
  completedMetadata?: { checksumSha256: string };

  async findSolicitation(id: string) {
    return id === this.solicitation.id ? this.solicitation : null;
  }
  async createUpload(upload: Omit<MultipartUploadRecord, "status">) {
    this.upload = { ...upload, status: "IN_PROGRESS" };
  }
  async findUpload(id: string) {
    return this.upload?.id === id ? this.upload : null;
  }
  async completeUploadWithFile(input: { checksumSha256: string }) {
    this.completedMetadata = input;
    if (this.upload) this.upload.status = "COMPLETED";
  }
}

class FakeStorage implements MultipartStorage {
  checksum = createHash("sha256").update("bid package").digest("hex");
  completedParts?: CompletedPart[];

  async create() {
    return "s3-upload-id";
  }
  async abort() {}
  async signPart(
    _key: string,
    _uploadId: string,
    partNumber: number,
    _contentLength: number,
    _expiresIn: number
  ) {
    return `https://storage.invalid/part/${partNumber}`;
  }
  async complete(_key: string, _uploadId: string, parts: CompletedPart[]) {
    this.completedParts = parts;
  }
  async checksumSha256() {
    return this.checksum;
  }
}

function createFixture() {
  const repository = new FakeRepository();
  const storage = new FakeStorage();
  let now = repository.solicitation.dueDate.getTime() - 1;
  return {
    repository,
    storage,
    setNow(value: number) {
      now = value;
    },
    service: new MultipartUploadService(repository, storage, () => now)
  };
}

test("init rejects a request made after the solicitation deadline", async () => {
  const fixture = createFixture();
  fixture.setNow(fixture.repository.solicitation.dueDate.getTime() + 1);

  await assert.rejects(
    fixture.service.init({
      userId: randomUUID(),
      role: "vendor",
      solicitationId: fixture.repository.solicitation.id,
      fileName: "bid.pdf",
      contentType: "application/pdf",
      fileSize: 12
    }),
    (error: unknown) => error instanceof UploadError && error.status === 403
  );
});

test("init rejects a request at the exact solicitation deadline", async () => {
  const fixture = createFixture();
  fixture.setNow(fixture.repository.solicitation.dueDate.getTime());

  await assert.rejects(
    fixture.service.init({
      userId: randomUUID(),
      role: "vendor",
      solicitationId: fixture.repository.solicitation.id,
      fileName: "bid.pdf",
      contentType: "application/pdf",
      fileSize: 12
    }),
    (error: unknown) => error instanceof UploadError && error.status === 403
  );
});

test("completion accepts a pre-cutoff upload during the five-minute grace window", async () => {
  const fixture = createFixture();
  const userId = randomUUID();
  const started = await fixture.service.init({
    userId,
    role: "vendor",
    solicitationId: fixture.repository.solicitation.id,
    fileName: "bid.pdf",
    contentType: "application/pdf",
    fileSize: PART_SIZE_BYTES + 3
  });
  const parts: CompletedPart[] = [
    { partNumber: 1, etag: '"part-one"' },
    { partNumber: 2, etag: '"part-two"' }
  ];
  fixture.setNow(
    fixture.repository.solicitation.dueDate.getTime() +
      SUBMISSION_GRACE_MS -
      1
  );

  const result = await fixture.service.complete({
    userId,
    uploadId: started.uploadId,
    submissionWindowToken: started.submissionWindowToken,
    parts,
    checksumSha256: fixture.storage.checksum
  });

  assert.equal(result.checksumSha256, fixture.storage.checksum);
  assert.deepEqual(fixture.storage.completedParts, parts);
  assert.equal(fixture.repository.completedMetadata?.checksumSha256, fixture.storage.checksum);
  assert.equal(fixture.repository.upload?.status, "COMPLETED");
});

test("completion rejects a pre-cutoff upload after the grace window", async () => {
  const fixture = createFixture();
  const userId = randomUUID();
  const started = await fixture.service.init({
    userId,
    role: "vendor",
    solicitationId: fixture.repository.solicitation.id,
    fileName: "bid.pdf",
    contentType: "application/pdf",
    fileSize: 3
  });
  fixture.setNow(
    fixture.repository.solicitation.dueDate.getTime() +
      SUBMISSION_GRACE_MS +
      1
  );

  await assert.rejects(
    fixture.service.complete({
      userId,
      uploadId: started.uploadId,
      submissionWindowToken: started.submissionWindowToken,
      parts: [{ partNumber: 1, etag: '"part-one"' }],
      checksumSha256: fixture.storage.checksum
    }),
    (error: unknown) => error instanceof UploadError && error.status === 403
  );
});
