// Side-effect import: this file's only job is to call expect.extend().
// Consumers add it to their Vitest config, e.g.
//   test: { setupFiles: ["result-guard-vitest"] }
import "./matchers.ts";
