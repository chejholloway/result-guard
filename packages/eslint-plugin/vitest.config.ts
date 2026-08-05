import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    // Type-aware linting against a real tsconfig is inherently slower
    // than a unit test; give it real headroom instead of a default
    // timeout that will flake under load.
    testTimeout: 30_000,
  },
});
