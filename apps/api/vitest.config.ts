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
      STORAGE_DRIVER: "memory",
      // Test-only master key (32 bytes of 0x07). Never used outside this suite.
      BID_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      BID_ENCRYPTION_KEY_ID: "test",
      BID_UPLOAD_GRACE_SECONDS: "0",
      BID_MAX_FILE_MB: "1",
      BID_MAX_FILES: "3",
    },
  },
});
