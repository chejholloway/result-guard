// Side-effect import: this file's only job is to call expect.extend().
// Consumers add it to their Vitest config, e.g.
//   test: { setupFiles: ["@chejholloway/result-guard-vitest"] }
import { expect } from "vitest";
import { resultMatchers } from "./core.ts";

expect.extend(resultMatchers);

interface ResultMatchers<R = unknown> {
  toBeOk(): R;
  toBeErr(): R;
  toMatchOk(expected: unknown): R;
  toMatchErr(expected: unknown): R;
}

declare module "vitest" {
  interface Assertion<T = any> extends ResultMatchers<T> {}
  interface AsymmetricMatchersContaining extends ResultMatchers {}
}
