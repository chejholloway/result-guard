import { describe, expectTypeOf, it } from "vitest";
import { guard } from "../src/guard.ts";
import type { DefaultGuardError } from "../src/default-error.ts";
import type { Result, ResultAsync } from "neverthrow";

describe("guard() type inference", () => {
  it("infers Result<T, DefaultGuardError> for a synchronous function with no mapError", () => {
    function parseJson(json: string): { x: number } {
      return JSON.parse(json);
    }
    const guarded = guard(parseJson);
    expectTypeOf(guarded).toBeFunction();
    expectTypeOf(guarded("{}")).toEqualTypeOf<Result<{ x: number }, DefaultGuardError>>();
  });

  it("infers ResultAsync<T, DefaultGuardError> for an async function, not Result<Promise<T>>", () => {
    async function fetchUser(id: string): Promise<{ id: string }> {
      return { id };
    }
    const guarded = guard(fetchUser);
    expectTypeOf(guarded("123")).toEqualTypeOf<ResultAsync<{ id: string }, DefaultGuardError>>();
  });

  it("infers the mapError return type as the Err type, fully replacing DefaultGuardError", () => {
    function risky(): number {
      return 1;
    }
    type ParseError = { kind: "parse-error" };
    const guarded = guard(risky, (): ParseError => ({ kind: "parse-error" }));
    expectTypeOf(guarded()).toEqualTypeOf<Result<number, ParseError>>();
  });

  it("does not silently coerce a sync function's guarded result into a Promise", () => {
    function sync(): number {
      return 1;
    }
    const guarded = guard(sync);
    // If this ever regressed to returning a Promise for sync input,
    // this line stops compiling.
    expectTypeOf(guarded()).not.toMatchTypeOf<Promise<unknown>>();
  });

  it("infers ResultAsync<T, E> for a function returning a non-native thenable", () => {
    // A hand-rolled / Bluebird-style thenable (PromiseLike but not the
    // native Promise overload) must still resolve to ResultAsync<T, E>
    // and be awaited, not wrapped as Ok(theThenable).
    function withCustomThenable(): PromiseLike<number> {
      return {
        then(onFulfilled: (v: number) => unknown) {
          return Promise.resolve().then(() => onFulfilled(1));
        },
      };
    }
    const guarded = guard(withCustomThenable);
    expectTypeOf(guarded()).toEqualTypeOf<ResultAsync<number, DefaultGuardError>>();
  });

  it("double-guarding yields a single (nested) Result, not a flattened one", () => {
    function parse(x: string): number {
      return Number(x);
    }
    const inner = guard(parse);
    const double = guard(inner);
    // Spec-literal: the inner Result is the outer guard's *value*, so the
    // type is Result<Result<number, DefaultGuardError>, DefaultGuardError>.
    // It must NOT be flattened to Result<number, ...>.
    expectTypeOf(double("1")).toEqualTypeOf<
      Result<Result<number, DefaultGuardError>, DefaultGuardError>
    >();
  });
});
