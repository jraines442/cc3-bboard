import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { seedDemo } from "@cc3-bboard/database/seed";
import { hash } from "@node-rs/argon2";
import { PrismaClient } from "@prisma/client";
import { repoRoot, TEST_PASSWORD, testDatabaseUrl } from "./test-db";

/**
 * Recreates a throwaway `<db>_test` database, applies migrations and seeds it.
 * The audit log is append-only by trigger, so a fresh database is the only way
 * to reset state between runs.
 */
export default async function setup() {
  const url = testDatabaseUrl();
  const dbName = new URL(url).pathname.slice(1);
  if (!dbName.endsWith("_test"))
    throw new Error(`Refusing to recreate non-test database ${dbName}`);

  const admin = new URL(url);
  admin.pathname = "/postgres";
  const adminClient = new PrismaClient({ datasourceUrl: admin.toString() });
  try {
    await adminClient.$executeRawUnsafe(
      `DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`,
    );
    await adminClient.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  } finally {
    await adminClient.$disconnect();
  }

  execFileSync(
    process.execPath,
    [
      resolve(repoRoot, "node_modules/prisma/build/index.js"),
      "migrate",
      "deploy",
    ],
    {
      cwd: resolve(repoRoot, "packages/database"),
      env: { ...process.env, DATABASE_URL: url, DOTENV_OVERRIDE: "false" },
      stdio: "pipe",
    },
  );

  const prisma = new PrismaClient({ datasourceUrl: url });
  try {
    await seedDemo(prisma, { passwordHash: await hash(TEST_PASSWORD) });
  } finally {
    await prisma.$disconnect();
  }
}
