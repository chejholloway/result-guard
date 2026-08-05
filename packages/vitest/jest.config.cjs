/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  rootDir: ".",
  roots: ["<rootDir>/test"],
  testMatch: ["**/*.test.ts"],
  transform: {
    "^.+\\.ts$": [
      "ts-jest",
      {
        tsconfig: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          esModuleInterop: true,
          strict: true,
          verbatimModuleSyntax: false,
          // The base tsconfig builds with `rewriteRelativeImportExtensions: true`
          // (source imports `./guard.ts` so `tsc` can emit `./guard.js`). That
          // rewrite would also apply to Jest's transpile and leave `require("./guard.js")`
          // behind, which doesn't exist on disk. Keep the `.ts` specifier here so
          // Jest resolves the real source file.
          rewriteRelativeImportExtensions: false,
        },
      },
    ],
  },
  moduleNameMapper: {
    // Run the same matchers suite against current core source, no build step.
    "^@chejholloway/result-guard$": "<rootDir>/../core/src/index.ts",
    // Let test files `import { describe, it, expect } from "vitest"` run
    // under Jest by mapping the `vitest` module to Jest's globals.
    "^vitest$": "<rootDir>/vitest-shim.cjs",
  },
  // Registers toBeOk/toBeErr/toMatchOk/toMatchErr for Jest's expect.
  // setupFilesAfterEnv runs after Jest's expect is installed, so
  // expect.extend is available here (unlike setupFiles).
  setupFilesAfterEnv: ["<rootDir>/jest.setup.cjs"],
};
