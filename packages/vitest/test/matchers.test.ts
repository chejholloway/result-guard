import { describe, it, expect } from "vitest";
import { guard } from "@chejholloway/result-guard";
import { ok, err } from "neverthrow";

describe("toBeOk / toBeErr", () => {
  function parseJson(json: string): unknown {
    return JSON.parse(json);
  }
  const guarded = guard(parseJson);

  it("passes toBeOk on a successful Result", () => {
    expect(guarded("{}")).toBeOk();
  });

  it("passes toBeErr on a failed Result", () => {
    expect(guarded("{bad}")).toBeErr();
  });

  it("fails toBeOk with a readable message when given an Err", () => {
    expect(() => expect(guarded("{bad}")).toBeOk()).toThrowError(/expected Result to be Ok/);
  });

  it("fails with a specific hint when given a raw (non-Result) value", () => {
    expect(() => expect(42).toBeOk()).toThrowError(/Did you forget to await a ResultAsync/);
  });
});

describe("toMatchOk / toMatchErr", () => {
  it("matches the Ok value with normal deep equality, including partial matchers", () => {
    const result = ok({ id: "123", name: "Alice", createdAt: new Date() });
    expect(result).toMatchOk(
      expect.objectContaining({ id: "123", name: "Alice" })
    );
  });

  it("matches the Err value", () => {
    const result = err({ kind: "not-found", id: "999" });
    expect(result).toMatchErr({ kind: "not-found", id: "999" });
  });

  it("fails toMatchOk when the Result is actually an Err", () => {
    const result = err(new Error("boom"));
    expect(() => expect(result).toMatchOk({})).toThrowError(/expected Result to be Ok matching/);
  });
});

describe("async guarded functions", () => {
  async function fetchUser(id: string) {
    if (!id) throw new Error("missing id");
    return { id, name: "Alice" };
  }
  const guardedFetch = guard(fetchUser);

  it("works once the ResultAsync is awaited", async () => {
    const result = await guardedFetch("123");
    expect(result).toBeOk();
    expect(result).toMatchOk({ id: "123", name: "Alice" });
  });

  it("gives the awaiting hint if someone forgets to await the ResultAsync", () => {
    // Passing the un-awaited ResultAsync directly is the real-world
    // mistake this matcher is meant to catch early with a clear message
    // instead of a confusing generic assertion failure.
    const notAwaited = guardedFetch("123");
    expect(() => expect(notAwaited).toBeOk()).toThrowError(/Did you forget to await/);
  });
});
