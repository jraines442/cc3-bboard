import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import { z } from "zod";

// One .env at the repo root (three levels up from src/ and dist/). It wins over
// machine-wide variables unless DOTENV_OVERRIDE=false (set inside Docker).
loadEnv({
  path: resolve(import.meta.dirname, "../../../.env"),
  override: process.env.DOTENV_OVERRIDE !== "false",
});

const bool = z.enum(["true", "false"]).transform((v) => v === "true");

export const config = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    API_PORT: z.coerce.number().int().positive().default(3000),
    WEB_ORIGIN: z.string().url().default("http://localhost:8173"),
    DATABASE_URL: z.string().url(),
    SESSION_COOKIE_NAME: z.string().min(1).default("bidboard_session"),
    SESSION_TTL_HOURS: z.coerce.number().positive().default(12),
    COOKIE_SECURE: bool.default("false"),
    RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().positive().default(15),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(600),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),

    // Object storage: any S3-compatible service (SeaweedFS locally, S3/R2/B2 in production).
    STORAGE_DRIVER: z.enum(["s3", "memory"]).default("s3"),
    S3_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(3).default("bid-board"),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_FORCE_PATH_STYLE: bool.default("true"),

    // Sealed bids. The master key wraps every per-file data key; losing it makes
    // sealed files unrecoverable, rotating it needs a new BID_ENCRYPTION_KEY_ID.
    BID_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, "base64").length === 32, {
        message:
          "must be 32 random bytes, base64-encoded (node -e \"console.log(crypto.randomBytes(32).toString('base64'))\")",
      }),
    BID_ENCRYPTION_KEY_ID: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,32}$/)
      .default("k1"),
    BID_MAX_FILE_MB: z.coerce.number().int().positive().max(5_000).default(100),
    BID_MAX_FILES: z.coerce.number().int().positive().max(50).default(10),
    /** An upload that starts before the deadline may finish this long after it. */
    BID_UPLOAD_GRACE_SECONDS: z.coerce
      .number()
      .int()
      .min(0)
      .max(900)
      .default(120),
  })
  .refine(
    (c) => !(c.NODE_ENV === "production" && c.STORAGE_DRIVER === "memory"),
    {
      message: "STORAGE_DRIVER=memory is for tests only",
      path: ["STORAGE_DRIVER"],
    },
  )
  .parse(process.env);

export type Config = typeof config;
