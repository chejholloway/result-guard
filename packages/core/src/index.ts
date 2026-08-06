/**
 * Result Guard — Wrap throwing functions to return Result types.
 *
 * This package provides a `guard()` function that converts throwing functions
 * into functions that return `Result<T, E>` (sync) or `ResultAsync<T, E>` (async),
 * making error handling explicit and type-safe. It also includes a class method
 * decorator `@ResultGuard()` for class-based codebases.
 *
 * @example
 * ```ts
 * import { guard } from "@chejholloway/result-guard";
 *
 * const parse = guard((json: string) => JSON.parse(json));
 * const result = parse('{"id": 123}');
 * if (result.isOk()) {
 *   console.log(result.value);
 * } else {
 *   console.error(result.error);
 * }
 * ```
 *
 * @packageDocumentation
 */

export { guard } from "./guard.ts";
export type { MapError } from "./guard.ts";
export { defaultMapError, type DefaultGuardError } from "./default-error.ts";
export { ResultGuard } from "./decorator.ts";
export { ok, err, Result, ResultAsync, type Ok, type Err } from "neverthrow";
