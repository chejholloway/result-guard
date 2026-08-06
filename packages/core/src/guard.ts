import { Result, ResultAsync, ok, err, fromPromise } from "neverthrow";
import { defaultMapError, type DefaultGuardError } from "./default-error.ts";

/**
 * A function that transforms an unknown error into a typed error value.
 *
 * Use this with `guard()` to control what shape your `Err` values take.
 * The function receives whatever was thrown (an Error object, a string,
 * a custom error type, or anything else) and returns your application's
 * error representation.
 *
 * @example
 * ```ts
 * type AppError = { kind: "network"; message: string };
 * const mapError: MapError<AppError> = (e) => ({
 *   kind: "network",
 *   message: e instanceof Error ? e.message : "Unknown error"
 * });
 * ```
 */
export type MapError<E> = (e: unknown) => E;

/**
 * Type guard for values that are already a neverthrow Result/ResultAsync.
 *
 * This is used internally so a caller-supplied `mapError` receives the
 * original thrown value. The contract here is that `guard()` never re-wraps
 * or flattens a value a caller already produced as a Result.
 *
 * @internal
 */
function isResultLike(value: unknown): value is { isOk: () => boolean } {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as any).isOk === "function"
  );
}

/**
 * Duck-typed thenable check.
 *
 * `raw instanceof Promise` misses real-world async values: Bluebird, other
 * Promise/A+ implementations, and hand-rolled `{ then() {} }` objects are not
 * `instanceof Promise` but still need to be awaited and unwrapped. Anything
 * with a callable `then` is treated as async here. This also catches neverthrow's
 * `ResultAsync`, which is a thenable but not `instanceof Promise`.
 *
 * @internal
 */
function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as any).then === "function"
  );
}

/**
 * Run a caller-supplied mapError, but never let it blow up.
 *
 * If `mapError` itself throws, the exception would escape `guard()` entirely,
 * defeating the whole point of wrapping a throwing function. This falls back
 * to the default mapping so we still return an Err.
 *
 * @internal
 */
function safeMapError(mapError: MapError<unknown>, e: unknown): unknown {
  try {
    return mapError(e);
  } catch {
    return defaultMapError(e);
  }
}

/**
 * Wraps an async function so that errors become ResultAsync values.
 *
 * Instead of letting exceptions bubble up, `guard()` captures them and
 * returns either an `Ok(value)` or `Err(error)`. This makes error handling
 * explicit in your type signatures — callers must handle both success and
 * failure cases.
 *
 * @example
 * ```ts
 * const fetchUser = guard(async (id: string) => {
 *   const r = await fetch(`/users/${id}`);
 *   if (!r.ok) throw new Error(`status ${r.status}`);
 *   return r.json();
 * });
 *
 * const result = await fetchUser("123");
 * if (result.isOk()) {
 *   console.log(result.value);
 * } else {
 *   console.error(result.error);
 * }
 * ```
 *
 * @param fn - The async function to guard.
 * @param mapError - Optional callback to transform errors. Defaults to DefaultGuardError shape.
 * @returns A guarded function that returns ResultAsync<T, E>.
 */
export function guard<Args extends unknown[], T, E = DefaultGuardError>(
  fn: (...args: Args) => Promise<T>,
  mapError?: MapError<E>
): (...args: Args) => ResultAsync<T, E>;

/**
 * Wraps a function that returns a PromiseLike (non-native Promise).
 *
 * This overload handles Bluebird, other Promise/A+ implementations, and
 * hand-rolled thenables. These are still async values, so they map to
 * ResultAsync. This overload sits after the native Promise overload because
 * `Promise<T>` is assignable to `PromiseLike<T>`, so native async functions
 * bind to the more specific overload first.
 *
 * @param fn - The function returning a PromiseLike to guard.
 * @param mapError - Optional callback to transform errors. Defaults to DefaultGuardError shape.
 * @returns A guarded function that returns ResultAsync<T, E>.
 */
export function guard<Args extends unknown[], T, E = DefaultGuardError>(
  fn: (...args: Args) => PromiseLike<T>,
  mapError?: MapError<E>
): (...args: Args) => ResultAsync<T, E>;

/**
 * Wraps a synchronous function so that errors become Result values.
 *
 * Instead of letting exceptions bubble up, `guard()` captures them and
 * returns either an `Ok(value)` or `Err(error)`. This makes error handling
 * explicit in your type signatures — callers must handle both success and
 * failure cases.
 *
 * @example
 * ```ts
 * const parse = guard((json: string) => JSON.parse(json));
 *
 * const result = parse('{"id": 123}');
 * if (result.isOk()) {
 *   console.log(result.value);
 * } else {
 *   console.error(result.error);
 * }
 * ```
 *
 * @param fn - The synchronous function to guard.
 * @param mapError - Optional callback to transform errors. Defaults to DefaultGuardError shape.
 * @returns A guarded function that returns Result<T, E>.
 */
export function guard<Args extends unknown[], T, E = DefaultGuardError>(
  fn: (...args: Args) => T,
  mapError?: MapError<E>
): (...args: Args) => Result<T, E>;

/**
 * Wraps a function that already returns a Result.
 *
 * The contract here is that `guard()` passes the caller's own Result straight
 * through as the value it wraps — it does NOT flatten it and it does NOT
 * re-wrap it. The result is therefore `Result<Result<T, X>, E2>`, where E2 is
 * the error type of this outer guard's own mapError. This makes double-guarding
 * `guard(guard(fn))` explicit and type-honest rather than silently nested.
 *
 * @param fn - The function returning a Result to guard.
 * @param mapError - Optional callback to transform errors. Defaults to DefaultGuardError shape.
 * @returns A guarded function that returns Result<Result<T, X>, E>.
 */
export function guard<Args extends unknown[], T, X, E = DefaultGuardError>(
  fn: (...args: Args) => Result<T, X>,
  mapError?: MapError<E>
): (...args: Args) => Result<Result<T, X>, E>;

/**
 * Wraps a function that already returns a ResultAsync.
 *
 * The contract here is that `guard()` passes the caller's own ResultAsync straight
 * through as the value it wraps — it does NOT flatten it and it does NOT
 * re-wrap it. The result is therefore `ResultAsync<ResultAsync<T, X>, E2>`,
 * where E2 is the error type of this outer guard's own mapError. This makes
 * double-guarding `guard(guard(fn))` explicit and type-honest rather than silently nested.
 *
 * @param fn - The function returning a ResultAsync to guard.
 * @param mapError - Optional callback to transform errors. Defaults to DefaultGuardError shape.
 * @returns A guarded function that returns ResultAsync<ResultAsync<T, X>, E>.
 */
export function guard<Args extends unknown[], T, X, E = DefaultGuardError>(
  fn: (...args: Args) => ResultAsync<T, X>,
  mapError?: MapError<E>
): (...args: Args) => ResultAsync<ResultAsync<T, X>, E>;

/**
 * Implementation signature (not part of the public call-site type).
 *
 * @internal
 */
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
