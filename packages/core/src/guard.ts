import { Result, ResultAsync, ok, err, fromPromise } from "neverthrow";
import { defaultMapError, type DefaultGuardError } from "./default-error";

export type MapError<E> = (e: unknown) => E;

/**
 * Type guard for values that are already a neverthrow Result/ResultAsync.
 * Used so guard() never double-wraps a value a caller already returned
 * as a Result (e.g. when composing guarded functions).
 */
function isResultLike(value: unknown): value is { isOk: () => boolean } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as any).isOk === "function"
  );
}

// Overload 1: fn returns a Promise -> guarded version returns ResultAsync.
// Must come first: TS picks the first overload an argument is assignable
// to, and an async function is also structurally assignable to overload 2
// (with T inferred as Promise<X>), which is not what we want.
//
// E defaults to DefaultGuardError, not bare `unknown` -- an unconfigured
// call site still gets a real, narrowable Err shape (see default-error.ts
// for why it stops at "was this a real Error" and goes no further).
// Passing a mapError overrides this completely, same as before.
export function guard<Args extends unknown[], T, E = DefaultGuardError>(
  fn: (...args: Args) => Promise<T>,
  mapError?: MapError<E>
): (...args: Args) => ResultAsync<T, E>;

// Overload 2: fn is synchronous -> guarded version returns Result.
export function guard<Args extends unknown[], T, E = DefaultGuardError>(
  fn: (...args: Args) => T,
  mapError?: MapError<E>
): (...args: Args) => Result<T, E>;

// Implementation signature (not part of the public call-site type).
export function guard(
  fn: (...args: unknown[]) => unknown,
  mapError: MapError<unknown> = defaultMapError
): (...args: unknown[]) => unknown {
  return (...args: unknown[]) => {
    let raw: unknown;

    try {
      raw = fn(...args);
    } catch (e) {
      // Only reachable for genuinely synchronous throws. An `async`
      // function that throws never lands here -- JS converts that into
      // a rejected promise before this catch block ever sees it.
      return err(mapError(e));
    }

    if (raw instanceof Promise) {
      // The awaited value might itself already be a Result -- this
      // happens when fn is async and internally returns another guarded
      // (async) call's ResultAsync, which JS's promise resolution
      // procedure unwraps to a plain Result by the time we see it here.
      // fromPromise() has no way to know that on its own, so flatten it
      // ourselves instead of producing Ok(Result(...)).
      return fromPromise(raw, mapError).andThen((value) =>
        isResultLike(value) ? (value as Result<unknown, unknown>) : ok(value)
      );
    }

    if (isResultLike(raw)) {
      // fn already returned a Result synchronously (likely composed from
      // another guarded call) -- pass it through instead of wrapping it.
      return raw;
    }

    return ok(raw);
  };
}
