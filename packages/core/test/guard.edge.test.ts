import { describe, it, expect } from "vitest";
import { guard } from "../src/guard";
import { ok, err } from "neverthrow";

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

  it("preserves a Result thrown by a sync fn verbatim (no mapError re-wrap)", () => {
    const thrown = err("boom");
    const guarded = guard(() => {
      throw thrown;
    });
    const result = guarded();
    // Spec-literal: the thrown Result is returned as-is, not wrapped in an
    // Err. `throw err("boom")` -> Err("boom"); `throw ok(1)` -> Ok(1).
    expect(result.isErr()).toBe(true);
    if (result.isErr()) expect(result.error as unknown).toBe("boom");
  });

  it("returns Ok(1) when an Ok is thrown (thrown Result propagates, generic E matches)", () => {
    const guarded = guard(() => {
      throw ok(1);
    });
    const result = guarded();
    expect(result.isOk()).toBe(true);
    if (result.isOk()) expect(result.value).toBe(1);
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
    if (result.isErr()) {
      // The failing caller mapError must NOT escape -- we fall back to the
      // default mapping and the Err is a real DefaultGuardError shape.
      const e = result.error as { kind: string };
      expect(e.kind === "error" || e.kind === "unknown").toBe(true);
    }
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
    const e = (result as { error: { kind: string } }).error;
    expect(e.kind === "error" || e.kind === "unknown").toBe(true);
  });

  it("double-guarding a sync guarded fn yields a single (nested) Result, not flattened", () => {
    const inner = guard((x: number) => {
      if (x < 0) throw new Error("neg");
      return x;
    });
    const double = guard(inner as any);
    const res = (double as any)(1);
    // Spec-literal: the inner Result is the outer guard's *value*, so we get
    // Result<Result<number, DefaultGuardError>, E2> -- one Result wrapper,
    // never flattened to Result<number, ...> and never Ok(Result(...)).
    expect(res.isOk()).toBe(true);
    if (res.isOk()) {
      expect(res.value).toBeInstanceOf(Object);
      expect((res.value as { isOk: () => boolean }).isOk()).toBe(true);
      if ((res.value as { isOk: () => boolean }).isOk()) {
        expect((res.value as { value: number }).value).toBe(1);
      }
    }
  });

  it("double-guarding an async guarded fn yields a single (nested) ResultAsync", async () => {
    const inner = guard(async (x: number) => {
      if (x < 0) throw new Error("neg");
      return x;
    });
    const double = guard(inner as any);
    const res = await (double as any)(1);
    expect(res.isOk()).toBe(true);
    if (res.isOk()) {
      expect((res.value as { isOk: () => boolean }).isOk()).toBe(true);
      if ((res.value as { isOk: () => boolean }).isOk()) {
        expect((res.value as { value: number }).value).toBe(1);
      }
    }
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
