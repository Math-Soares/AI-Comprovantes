import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@ai-comprovantes/shared": resolve(__dirname, "packages/shared/src/index.ts"),
    },
  },
  test: {
    include: ["apps/api/src/**/*.test.ts", "packages/shared/src/**/*.test.ts"],
    environment: "node",
  },
});
