import { describe, expectTypeOf, it } from "vitest";
import { guard } from "../src/guard";
import type { DefaultGuardError } from "../src/default-error";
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
    // If this ever regresses to returning a Promise for sync input,
    // this line stops compiling.
    expectTypeOf(guarded()).not.toMatchTypeOf<Promise<unknown>>();
  });
});
