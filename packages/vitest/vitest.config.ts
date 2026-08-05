import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./src/index.ts"],
  },
  // The vitest package depends on the unbuilt `result-guard` workspace
  // package (its package.json `main` points at ./dist, which only exists
  // after `pnpm -r run build`). Resolve straight to source so the matcher
  // tests run against current code with no build step and pick up edits to
  // core immediately.
  resolve: {
    alias: {
      "@chejholloway/result-guard": resolve(process.cwd(), "../core/src/index.ts"),
    },
  },
});
