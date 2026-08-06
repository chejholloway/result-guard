/**
 * The default error shape that `guard()` produces when no custom `mapError` is supplied.
 *
 * This is deliberately minimal: the only thing genuinely inferable from an arbitrary
 * caught value, at runtime, with no knowledge of the call site, is whether it was a
 * real Error instance. This is NOT an attempt to guess domain-specific error categories
 * (validation vs. network vs. database, etc.) from shape or message content — that
 * information doesn't exist for a generic wrapper to read, and a library that claims
 * to infer it is overfitting to specific frameworks or just lying with a type that
 * looks more precise than it is.
 *
 * Callers who want real typed errors pass their own `mapError`, which fully replaces
 * this default — this only covers the unconfigured case.
 *
 * @example
 * ```ts
 * const result = guard(() => riskyOperation());
 * if (!result.isOk()) {
 *   if (result.error.kind === "error") {
 *     console.error(result.error.name, result.error.message);
 *   } else {
 *     console.error("Unknown error:", result.error.cause);
 *   }
 * }
 * ```
 */
export type DefaultGuardError =
  | { kind: "error"; name: string; message: string; cause: Error }
  | { kind: "unknown"; cause: unknown };

/**
 * Default error mapper used by `guard()` when no custom `mapError` is supplied.
 *
 * This function checks if the caught value is an Error instance and extracts
 * its name and message. For non-Error values, it treats them as unknown errors.
 *
 * @param e - The caught error value.
 * @returns A DefaultGuardError representing the error.
 *
 * @internal
 */
export function defaultMapError(e: unknown): DefaultGuardError {
  return e instanceof Error
    ? { kind: "error", name: e.name, message: e.message, cause: e }
    : { kind: "unknown", cause: e };
}
