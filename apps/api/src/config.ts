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
  })
  .parse(process.env);

export type Config = typeof config;
