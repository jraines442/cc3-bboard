import { resolve } from "node:path";
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

// One .env at the repo root serves every workspace. `override` makes this
// repo's settings win over machine-wide variables such as a global DATABASE_URL.
config({
  path: resolve(import.meta.dirname, "../../.env"),
  override: process.env.DOTENV_OVERRIDE !== "false",
});

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
});
