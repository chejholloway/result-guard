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

/**
 * Duck-typed thenable check. `raw instanceof Promise` misses real-world
 * async values: Bluebird, other Promise/A+ implementations, and hand-rolled
 * `{ then() {} }` objects are not `instanceof Promise` but still need to be
 * awaited and unwrapped. Anything with a callable `then` is treated as
 * async here. (This also catches neverthrow's `ResultAsync`, which is a
 * thenable but not `instanceof Promise`, so double-guarding an async
 * guarded fn would otherwise wrap it as `Ok(ResultAsync)`.)
 */
function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as any).then === "function"
  );
}

/**
 * Run a caller-supplied mapError, but never let it blow up. If mapError
 * itself throws, the exception would escape guard() entirely, defeating
 * the whole point of wrapping a throwing function. Fall back to the
 * default mapping so we still return an Err.
 */
function safeMapError(mapError: MapError<unknown>, e: unknown): unknown {
  try {
    return mapError(e);
  } catch {
    return defaultMapError(e);
  }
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

// Overload 1b: fn returns a PromiseLike that is NOT a native Promise
// (Bluebird, other Promise/A+ impls, hand-rolled thenables). Still async
// behavior, so it maps to ResultAsync -- must sit after the native Promise
// overload (Promise<T> is assignable to PromiseLike<T>, so native async fns
// bind to the more specific overload 1 first) and before the sync overload.
export function guard<Args extends unknown[], T, E = DefaultGuardError>(
  fn: (...args: Args) => PromiseLike<T>,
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
      //
      // A function that *throws* a Result (instead of returning one) has
      // already produced a structured failure value, so don't run it
      // through mapError -- that would yield Err(mapError(Result)) and
      // bury the real error inside a default-shaped cause. Preserve it.
      if (isResultLike(e)) return err(e as any);
      return err(safeMapError(mapError, e));
    }

    if (isThenable(raw)) {
      // The awaited value might itself already be a Result -- this
      // happens when fn is async and internally returns another guarded
      // (async) call's ResultAsync (which JS's promise resolution
      // procedure unwraps to a plain Result by the time we see it here),
      // or when fn returns a thenable that resolves to a Result.
      // fromPromise() has no way to know that on its own, so flatten it
      // ourselves instead of producing Ok(Result(...)). This branch also
      // catches ResultAsync itself (a thenable, not instanceof Promise),
      // so double-guarding an async guarded fn stays single-wrapped.
      return fromPromise(raw, (e) => safeMapError(mapError, e)).andThen((value) =>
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
