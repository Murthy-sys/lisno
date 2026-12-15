import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

import { developmentServer } from "./development-server";

let releaseApiBaseUrl = "/api/v1";

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: "lisno-release-api-target",
    apply: "build",
    configResolved(config) {
      releaseApiBaseUrl = config.env.VITE_API_URL ?? "/api/v1";
    },
    generateBundle() {
      // Public browser configuration only; release verification checks the actual build target.
      this.emitFile({ type: "asset", fileName: "api-target.json", source: JSON.stringify({ apiBaseUrl: releaseApiBaseUrl }) });
    }
  }],
  server: developmentServer,
  optimizeDeps: {
    esbuildOptions: {
      // Keep cached React chunks identical regardless of the launch directory.
      absWorkingDir: fileURLToPath(new URL(".", import.meta.url))
    }
  },
  worker: { format: "es" },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    env: {
      VITE_API_URL: "/api/v1"
    }
  }
});
