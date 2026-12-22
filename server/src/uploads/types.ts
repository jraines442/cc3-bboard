export type UploadStatus = "IN_PROGRESS" | "COMPLETED" | "FAILED";

export type SolicitationRecord = {
  id: string;
  dueDate: Date;
};

export type MultipartUploadRecord = {
  id: string;
  userId: string;
  solicitationId: string;
  objectKey: string;
  s3UploadId: string;
  fileName: string;
  contentType: string;
  fileSize: bigint;
  status: UploadStatus;
};

export type CompletedPart = { partNumber: number; etag: string };

export interface UploadRepository {
  findSolicitation(id: string): Promise<SolicitationRecord | null>;
  createUpload(upload: Omit<MultipartUploadRecord, "status">): Promise<void>;
  findUpload(id: string): Promise<MultipartUploadRecord | null>;
  completeUploadWithFile(input: {
    uploadId: string;
    solicitationId: string;
    userId: string;
    objectKey: string;
    fileName: string;
    contentType: string;
    fileSize: bigint;
    checksumSha256: string;
  }): Promise<void>;
}

export interface MultipartStorage {
  create(objectKey: string, contentType: string): Promise<string>;
  abort(objectKey: string, uploadId: string): Promise<void>;
  signPart(
    objectKey: string,
    uploadId: string,
    partNumber: number,
    contentLength: number,
    expiresIn: number
  ): Promise<string>;
  complete(
    objectKey: string,
    uploadId: string,
    parts: CompletedPart[]
  ): Promise<void>;
  checksumSha256(objectKey: string): Promise<string>;
}
