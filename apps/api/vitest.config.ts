import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./test/test-db";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // One shared database: run files sequentially so state is predictable.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: "test",
      DOTENV_OVERRIDE: "false",
      DATABASE_URL: testDatabaseUrl(),
      AUTH_RATE_LIMIT_MAX: "1000",
    },
  },
});
