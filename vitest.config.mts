import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // "server-only" throws outside a React Server bundle; tests run services directly.
      "server-only": path.resolve(import.meta.dirname, "tests/server-only.ts"),
    },
  },
  test: { environment: "node", include: ["tests/**/*.test.ts"], pool: "forks", setupFiles: ["tests/setup.ts"] },
});
