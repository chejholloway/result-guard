import { Result, ResultAsync, ok, err, fromPromise } from "neverthrow";
import { defaultMapError, type DefaultGuardError } from "./default-error.ts";

export type MapError<E> = (e: unknown) => E;

/**
 * Type guard for values that are already a neverthrow Result/ResultAsync.
 * Used so a caller-supplied `mapError` receives the *original* thrown value
 * (the spec-literal contract: guard() never re-wraps or flattens a value a
 * caller already produced as a Result).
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
 * thenable but not `instanceof Promise`.)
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

// Overload 3: fn returns a `Result<T, X>` (or `ResultAsync<T, X>`) directly.
// Spec-literal contract: guard() passes the caller's own Result straight
// through as the *value* it wraps -- it does NOT flatten it into Result<T, X>
// and it does NOT re-wrap it. The result is therefore Result<Result<T, X>, E2>
// (sync) or ResultAsync<ResultAsync<T, X>, E2> (async), where E2 is the error
// type of this outer guard's own mapError. This makes double-guarding
// `guard(guard(fn))` explicit and type-honest rather than silently nested.
export function guard<Args extends unknown[], T, X, E = DefaultGuardError>(
  fn: (...args: Args) => Result<T, X>,
  mapError?: MapError<E>
): (...args: Args) => Result<Result<T, X>, E>;

export function guard<Args extends unknown[], T, X, E = DefaultGuardError>(
  fn: (...args: Args) => ResultAsync<T, X>,
  mapError?: MapError<E>
): (...args: Args) => ResultAsync<ResultAsync<T, X>, E>;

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
      // already produced a structured value, so don't run it through
      // mapError -- that would yield Err(Result) and bury the real error.
      // Preserve it verbatim: `throw ok(1)` becomes Ok(1), `throw err(x)`
      // becomes Err(x), with the thrown Result's own type carried through.
      if (isResultLike(e)) return e;
      return err(safeMapError(mapError, e));
    }

    if (isThenable(raw)) {
      // Await and unwrap async values. If fn returns a ResultAsync, it
      // resolves to a plain Result -- that Result is just the value this
      // guard wraps (it becomes Result<Result<T, X>, E2>), so we do NOT
      // flatten it. Likewise a thenable that resolves to a Result.
      return fromPromise(raw, (e) => safeMapError(mapError, e)).andThen((value) =>
        ok(value)
      );
    }

    // fn returned a value (which may itself be a Result/ResultAsync -- in
    // which case it is wrapped as-is, per the spec-literal contract). Wrap
    // it as the success value of this guard's own Result.
    return ok(raw);
  };
}
