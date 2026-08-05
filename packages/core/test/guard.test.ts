import { describe, it, expect } from "vitest";
import { guard } from "../src/guard";

describe("guard() - synchronous functions", () => {
  function parseJson(json: string): unknown {
    return JSON.parse(json);
  }

  const guardedParse = guard(parseJson);

  it("returns Ok on valid input, without becoming a Promise", () => {
    const result = guardedParse('{"x":1}');
    expect(result).not.toBeInstanceOf(Promise);
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toEqual({ x: 1 });
    }
  });

  it("returns Err on malformed input instead of throwing", () => {
    const result = guardedParse("{bad json}");
    expect(result.isErr()).toBe(true);
  });

  it("defaults to the DefaultGuardError shape when no mapError is given", () => {
    const result = guardedParse("{bad json}");
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      // JSON.parse throws a real SyntaxError, so this should land on the
      // "error" branch of DefaultGuardError, not "unknown".
      expect(result.error.kind).toBe("error");
      if (result.error.kind === "error") {
        expect(result.error.cause).toBeInstanceOf(Error);
        expect(typeof result.error.message).toBe("string");
      }
    }
  });

  it("passes the mapError function the raw thrown value", () => {
    const guardedWithMap = guard(parseJson, (e) =>
      e instanceof Error ? { kind: "parse-error", message: e.message } : { kind: "unknown" }
    );
    const result = guardedWithMap("{bad json}");
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.kind).toBe("parse-error");
    }
  });
});

describe("guard() - async functions", () => {
  async function fetchUser(id: string): Promise<{ id: string; name: string }> {
    if (!id) throw new Error("missing id");
    return { id, name: "Alice" };
  }

  const guardedFetch = guard(fetchUser);

  it("returns a ResultAsync that resolves to Ok", async () => {
    const result = await guardedFetch("123");
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toEqual({ id: "123", name: "Alice" });
    }
  });

  it("converts a thrown error inside an async fn into Err, not a rejection", async () => {
    // If this were a plain try/catch-free call, awaiting it would throw.
    // guard() must intercept the rejection and surface it as Err instead.
    await expect(guardedFetch("")).resolves.toBeDefined();
    const result = await guardedFetch("");
    expect(result.isErr()).toBe(true);
  });
});

describe("guard() - composition", () => {
  async function inner(id: string) {
    if (!id) throw new Error("missing id");
    return { id };
  }
  const guardedInner = guard(inner);

  async function outer(id: string) {
    // Returns a ResultAsync directly, rather than a raw value.
    return guardedInner(id);
  }

  it("does not flatten a ResultAsync returned from a composed guarded call", async () => {
    const guardedOuter = guard(outer as unknown as (id: string) => Promise<{ id: string }>);
    const result = await guardedOuter("42");
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      // Spec-literal: `outer` returns a ResultAsync, which is this guard's
      // *value* -- so result.value is itself a ResultAsync, not the raw
      // { id } object. One ResultAsync wrapper around another (never
      // flattened to a plain value, never double-wrapped into Ok(Result)).
      const inner = result.value as unknown as { isOk: () => boolean; value: unknown };
      expect(typeof inner.isOk).toBe("function");
      expect(inner.isOk()).toBe(true);
      if (inner.isOk()) expect(inner.value).toEqual({ id: "42" });
    }
  });
});
