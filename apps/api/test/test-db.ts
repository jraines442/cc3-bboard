import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";

const root = resolve(import.meta.dirname, "../../..");

/**
 * The test database is the dev DATABASE_URL with `_test` appended to the
 * database name, so tests can never point at dev or production data.
 */
export function testDatabaseUrl(): string {
  const env: Record<string, string> = {};
  loadEnv({ path: resolve(root, ".env"), processEnv: env });
  const base = env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL missing from .env");
  const url = new URL(base);
  const name = url.pathname.replace(/^\//, "");
  url.pathname = `/${name}_test`;
  return url.toString();
}

export const repoRoot = root;

/** Password for every seeded account in the test database. */
export const TEST_PASSWORD = "test-demo-password-123";
