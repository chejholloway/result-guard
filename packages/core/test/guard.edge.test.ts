import { describe, it, expect } from "vitest";
import { guard } from "../src/guard";
import { err } from "neverthrow";

describe("guard() edge cases", () => {
  it("awaits a non-native thenable instead of wrapping it as Ok", async () => {
    // A hand-rolled thenable (the shape Bluebird / other Promise/A+
    // implementations use) is not an instanceof Promise, so the original
    // instanceof check missed it and wrapped the thenable itself as Ok.
    // A valid thenable's `then` returns a promise (so it is .catch-able),
    // which is what real libraries do.
    const customThenable = {
      then(onFulfilled: (v: number) => unknown) {
        return Promise.resolve().then(() => onFulfilled(42));
      },
    };
    const guarded = guard(() => customThenable as unknown as number);
    const result = await (guarded() as any);
    expect(result.isOk()).toBe(true);
    if (result.isOk()) expect(result.value).toBe(42);
  });

  it("preserves a Result thrown by a sync fn as Err (no mapError double-wrap)", () => {
    const thrown = err("boom");
    const guarded = guard(() => {
      throw thrown;
    });
    const result = guarded();
    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error as unknown).toBe(thrown);
  });

  it("falls back to default error mapping when mapError throws (sync)", () => {
    const throwingMap = () => {
      throw new Error("mapError broke");
    };
    const guarded = guard(
      (x: number) => {
        if (x < 0) throw new Error("neg");
        return x;
      },
      throwingMap as any
    );
    const result = guarded(-1);
    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error).toBeDefined();
  });

  it("falls back to default error mapping when mapError throws (async)", async () => {
    const throwingMap = () => {
      throw new Error("mapError broke");
    };
    const guarded = guard(
      async (x: number) => {
        if (x < 0) throw new Error("neg");
        return x;
      },
      throwingMap as any
    );
    const result = await guarded(-1);
    expect(result.isErr()).toBe(true);
  });

  it("double-guarding a sync guarded fn does not double-wrap", () => {
    const inner = guard((x: number) => {
      if (x < 0) throw new Error("neg");
      return x;
    });
    const double = guard(inner as any);
    const res = (double as any)(1);
    expect(res.isOk()).toBe(true);
    if (res.isOk()) expect(res.value).toBe(1);
  });

  it("double-guarding an async guarded fn does not double-wrap", async () => {
    const inner = guard(async (x: number) => {
      if (x < 0) throw new Error("neg");
      return x;
    });
    const double = guard(inner as any);
    const res = await (double as any)(1);
    expect(res.isOk()).toBe(true);
    if (res.isOk()) expect(res.value).toBe(1);
  });

  it("does not specially handle generators (documented v1 non-goal)", () => {
    function* gen() {
      yield 1;
    }
    const guarded = guard(gen as any);
    const res = (guarded as any)();
    expect(res.isOk()).toBe(true);
  });
});
