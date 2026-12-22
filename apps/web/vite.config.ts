import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

const envDir = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, "");
  const apiPort = Number(env.API_PORT ?? 3000);
  const webPort = Number(env.WEB_PORT ?? 5173);

  return {
    envDir,
    plugins: [react()],
    server: {
      port: webPort,
      strictPort: true,
      proxy: {
        "/health": `http://localhost:${apiPort}`,
        "/api": `http://localhost:${apiPort}`,
      },
    },
  };
});
