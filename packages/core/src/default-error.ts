/**
 * The default Err shape guard() produces when the caller doesn't supply
 * their own mapError. Deliberately minimal: the only thing genuinely
 * inferable from an arbitrary caught value, at runtime, with no
 * knowledge of the call site, is whether it was a real Error instance.
 * This is NOT an attempt to guess domain-specific error categories
 * (validation vs. network vs. db, etc.) from shape or message content --
 * that information doesn't exist for a generic wrapper to read, and a
 * library that claims to infer it is overfitting to specific frameworks
 * or just lying with a type that looks more precise than it is.
 *
 * Callers who want real typed errors pass their own mapError, which
 * fully replaces this default -- this only covers the unconfigured case.
 */
export type DefaultGuardError =
  | { kind: "error"; name: string; message: string; cause: Error }
  | { kind: "unknown"; cause: unknown };

export function defaultMapError(e: unknown): DefaultGuardError {
  return e instanceof Error
    ? { kind: "error", name: e.name, message: e.message, cause: e }
    : { kind: "unknown", cause: e };
}
