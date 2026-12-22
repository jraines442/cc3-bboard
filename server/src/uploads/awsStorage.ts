import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  S3Client,
  UploadPartCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHash } from "node:crypto";
import { requiredEnv } from "../config.js";
import type { CompletedPart, MultipartStorage } from "./types.js";

let client: S3Client | undefined;
function getClient() {
  client ??= new S3Client({
    endpoint: requiredEnv("S3_ENDPOINT"),
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: requiredEnv("S3_ACCESS_KEY"),
      secretAccessKey: requiredEnv("S3_SECRET_KEY")
    }
  });
  return client;
}

export const multipartStorage: MultipartStorage = {
  async create(objectKey, contentType) {
    const result = await getClient().send(
      new CreateMultipartUploadCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: objectKey,
        ContentType: contentType
      })
    );
    if (!result.UploadId) {
      throw new Error("Object storage did not return a multipart upload ID");
    }
    return result.UploadId;
  },

  async abort(objectKey, uploadId) {
    await getClient().send(
      new AbortMultipartUploadCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: objectKey,
        UploadId: uploadId
      })
    );
  },

  signPart(objectKey, uploadId, partNumber, contentLength, expiresIn) {
    return getSignedUrl(
      getClient(),
      new UploadPartCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: objectKey,
        UploadId: uploadId,
        PartNumber: partNumber,
        ContentLength: contentLength
      }),
      { expiresIn }
    );
  },

  async complete(objectKey, uploadId, parts: CompletedPart[]) {
    await getClient().send(
      new CompleteMultipartUploadCommand({
        Bucket: requiredEnv("S3_BUCKET"),
        Key: objectKey,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts.map(({ partNumber, etag }) => ({
            PartNumber: partNumber,
            ETag: etag
          }))
        }
      })
    );
  },

  async checksumSha256(objectKey) {
    const response = await getClient().send(
      new GetObjectCommand({ Bucket: requiredEnv("S3_BUCKET"), Key: objectKey })
    );
    if (!response.Body) {
      throw new Error("Completed object has no readable body");
    }
    const hash = createHash("sha256");
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      hash.update(chunk);
    }
    return hash.digest("hex");
  }
};
