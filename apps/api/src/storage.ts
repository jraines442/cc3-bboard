import { Readable } from "node:stream";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { config } from "./config.js";

/** The object store the API needs: whole-object put, streaming get, delete. */
export interface BlobStore {
  put(key: string, body: Readable, contentType: string): Promise<void>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
}

/** Tests only (config refuses it in production). Holds bytes in a Map. */
export class MemoryStore implements BlobStore {
  readonly objects = new Map<string, Buffer>();

  async put(key: string, body: Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) chunks.push(Buffer.from(chunk as Buffer));
    this.objects.set(key, Buffer.concat(chunks));
  }

  async get(key: string) {
    const bytes = this.objects.get(key);
    if (!bytes) throw new Error(`No object at ${key}`);
    return Promise.resolve(Readable.from([bytes]));
  }

  async delete(key: string) {
    this.objects.delete(key);
    return Promise.resolve();
  }
}

class S3Store implements BlobStore {
  private readonly client: S3Client;
  private bucketReady: Promise<void> | undefined;

  constructor(private readonly bucket: string) {
    this.client = new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
      credentials:
        config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: config.S3_ACCESS_KEY_ID,
              secretAccessKey: config.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  /** Creates the bucket on first use, so a fresh SeaweedFS needs no setup step. */
  private ensureBucket() {
    this.bucketReady ??= (async () => {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
      } catch {
        await this.client.send(
          new CreateBucketCommand({ Bucket: this.bucket }),
        );
      }
    })().catch((error: unknown) => {
      this.bucketReady = undefined; // retry on the next call
      throw error;
    });
    return this.bucketReady;
  }

  async put(key: string, body: Readable, contentType: string) {
    await this.ensureBucket();
    // lib-storage streams in parts, so the body's length needn't be known upfront.
    await new Upload({
      client: this.client,
      params: {
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      },
    }).done();
  }

  async get(key: string) {
    const result = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!(result.Body instanceof Readable))
      throw new Error(`Object ${key} has no readable body`);
    return result.Body;
  }

  async delete(key: string) {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }
}

export const storage: BlobStore =
  config.STORAGE_DRIVER === "memory"
    ? new MemoryStore()
    : new S3Store(config.S3_BUCKET);
