import { randomUUID, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import { MAX_PARTS, PART_SIZE_BYTES, SUBMISSION_GRACE_MS } from "../config.js";
import {
  createSubmissionWindowToken,
  verifySubmissionWindowToken
} from "./token.js";
import type {
  CompletedPart,
  MultipartStorage,
  UploadRepository
} from "./types.js";

export class UploadError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

export class MultipartUploadService {
  constructor(
    private readonly repository: UploadRepository,
    private readonly storage: MultipartStorage,
    private readonly now: () => number = Date.now
  ) {}

  async init(input: {
    userId: string;
    role: string;
    solicitationId: string;
    fileName: string;
    contentType: string;
    fileSize: number;
  }) {
    if (input.role !== "vendor") {
      throw new UploadError("Only vendors can submit bid files", 403);
    }
    if (!Number.isSafeInteger(input.fileSize) || input.fileSize < 1) {
      throw new UploadError("File size must be a positive safe integer", 400);
    }
    if (input.fileSize > PART_SIZE_BYTES * MAX_PARTS) {
      throw new UploadError("File exceeds the multipart upload size limit", 400);
    }
    const solicitation = await this.repository.findSolicitation(input.solicitationId);
    if (!solicitation) {
      throw new UploadError("Solicitation not found", 404);
    }
    const now = this.now();
    if (now >= solicitation.dueDate.getTime()) {
      throw new UploadError("The solicitation submission deadline has passed", 403);
    }

    const uploadId = randomUUID();
    const objectKey = `sealed-submissions/${solicitation.id}/${input.userId}/${uploadId}`;
    const s3UploadId = await this.storage.create(objectKey, input.contentType);
    try {
      await this.repository.createUpload({
        id: uploadId,
        userId: input.userId,
        solicitationId: solicitation.id,
        objectKey,
        s3UploadId,
        fileName: input.fileName,
        contentType: input.contentType,
        fileSize: BigInt(input.fileSize)
      });
    } catch (error) {
      try {
        await this.storage.abort(objectKey, s3UploadId);
      } catch (abortError) {
        throw new AggregateError(
          [error, abortError],
          "Could not persist or clean up the multipart upload"
        );
      }
      throw error;
    }

    return {
      uploadId,
      objectKey,
      partSizeBytes: PART_SIZE_BYTES,
      submissionWindowToken: createSubmissionWindowToken(
        input.userId,
        solicitation.id,
        uploadId,
        solicitation.dueDate,
        now
      )
    };
  }

  async signPart(input: {
    userId: string;
    uploadId: string;
    partNumber: number;
    submissionWindowToken: string;
  }) {
    const claims = this.readSubmissionWindowToken(input.submissionWindowToken);
    if (claims.sub !== input.userId || claims.uploadId !== input.uploadId) {
      throw new UploadError("Submission window token does not match this upload", 403);
    }
    const upload = await this.requireUpload(input.uploadId, input.userId);
    if (claims.solicitationId !== upload.solicitationId) {
      throw new UploadError("Submission window token does not match this solicitation", 403);
    }
    const partCount = Math.ceil(Number(upload.fileSize) / PART_SIZE_BYTES);
    if (
      !Number.isInteger(input.partNumber) ||
      input.partNumber < 1 ||
      input.partNumber > Math.min(partCount, MAX_PARTS)
    ) {
      throw new UploadError("Part number is outside the expected file range", 400);
    }
    return {
      url: await this.storage.signPart(
        upload.objectKey,
        upload.s3UploadId,
        input.partNumber,
        Math.min(
          PART_SIZE_BYTES,
          Number(upload.fileSize) - (input.partNumber - 1) * PART_SIZE_BYTES
        ),
        Math.min(
          15 * 60,
          Math.max(1, Math.ceil((claims.graceUntilMs - this.now()) / 1000))
        )
      )
    };
  }

  async complete(input: {
    userId: string;
    uploadId: string;
    submissionWindowToken: string;
    parts: CompletedPart[];
    checksumSha256: string;
  }) {
    const claims = this.readSubmissionWindowToken(input.submissionWindowToken);
    if (claims.sub !== input.userId || claims.uploadId !== input.uploadId) {
      throw new UploadError("Submission window token does not match this upload", 403);
    }
    const upload = await this.requireUpload(input.uploadId, input.userId);
    if (claims.solicitationId !== upload.solicitationId) {
      throw new UploadError("Submission window token does not match this solicitation", 403);
    }
    if (this.now() > claims.dueDateMs + SUBMISSION_GRACE_MS) {
      throw new UploadError("The upload grace window has expired", 403);
    }
    const partCount = Math.ceil(Number(upload.fileSize) / PART_SIZE_BYTES);
    if (
      input.parts.length !== partCount ||
      input.parts.some(
        (part, index) =>
          part.partNumber !== index + 1 ||
          typeof part.etag !== "string" ||
          part.etag.length === 0
      )
    ) {
      throw new UploadError("All uploaded parts must be provided in order", 400);
    }
    if (!/^[a-f0-9]{64}$/i.test(input.checksumSha256)) {
      throw new UploadError("A valid SHA-256 checksum is required", 400);
    }

    await this.storage.complete(upload.objectKey, upload.s3UploadId, input.parts);
    const actualChecksum = await this.storage.checksumSha256(upload.objectKey);
    const expected = Buffer.from(input.checksumSha256.toLowerCase(), "hex");
    const actual = Buffer.from(actualChecksum.toLowerCase(), "hex");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new UploadError("Completed file checksum does not match", 400);
    }
    await this.repository.completeUploadWithFile({
      uploadId: upload.id,
      solicitationId: upload.solicitationId,
      userId: upload.userId,
      objectKey: upload.objectKey,
      fileName: upload.fileName,
      contentType: upload.contentType,
      fileSize: upload.fileSize,
      checksumSha256: actualChecksum
    });
    return { uploadId: upload.id, checksumSha256: actualChecksum };
  }

  private readSubmissionWindowToken(token: string) {
    try {
      return verifySubmissionWindowToken(token, this.now());
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        throw new UploadError("Submission window token is invalid or expired", 403);
      }
      throw error;
    }
  }

  private async requireUpload(uploadId: string, userId: string) {
    const upload = await this.repository.findUpload(uploadId);
    if (!upload || upload.userId !== userId) {
      throw new UploadError("Upload not found", 404);
    }
    if (upload.status !== "IN_PROGRESS") {
      throw new UploadError("Upload is no longer in progress", 409);
    }
    return upload;
  }
}
