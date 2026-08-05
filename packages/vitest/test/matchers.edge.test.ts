import { describe, it, expect } from "vitest";
import { guard } from "@chejholloway/result-guard";
import { ok, err } from "neverthrow";

describe("matchers - negation", () => {
  function parseJson(json: string): unknown {
    return JSON.parse(json);
  }
  const guarded = guard(parseJson);

  it("supports .not.toBeOk() on an Err", () => {
    expect(guarded("{bad}")).not.toBeOk();
  });

  it("supports .not.toBeErr() on an Ok", () => {
    expect(guarded("{}")).not.toBeErr();
  });

  it("fails .not.toBeOk() on an Ok with a sane message", () => {
    expect(() => expect(guarded("{}")).not.toBeOk()).toThrowError(
      /expected Result not to be Ok/
    );
  });

  it("fails .not.toBeErr() on an Err with a sane message", () => {
    expect(() => expect(guarded("{bad}")).not.toBeErr()).toThrowError(
      /expected Result not to be Err/
    );
  });
});

describe("matchers - asymmetric usage", () => {
  it("supports toBeOk/toBeErr as asymmetric matchers inside toEqual", () => {
    expect({ status: "done", result: ok("x") }).toEqual({
      status: "done",
      result: expect.toBeOk(),
    });
    expect({ status: "fail", result: err("boom") }).toEqual({
      status: "fail",
      result: expect.toBeErr(),
    });
  });

  it("supports toMatchOk/toMatchErr as asymmetric matchers inside toEqual", () => {
    // toMatchOk does full deep equality (use expect.objectContaining for
    // partial), so the asymmetric argument must match the value exactly.
    expect({ result: ok({ id: "1", name: "Alice" }) }).toEqual({
      result: expect.toMatchOk({ id: "1", name: "Alice" }),
    });
    expect({ result: err({ code: 404 }) }).toEqual({
      result: expect.toMatchErr({ code: 404 }),
    });
  });
});

describe("matchers - undefined / null boundaries", () => {
  it("toMatchOk matches Ok(undefined) and not Ok(null)", () => {
    expect(ok(undefined)).toMatchOk(undefined);
    expect(ok(undefined)).not.toMatchOk(null);
  });

  it("toMatchOk matches Ok(null)", () => {
    expect(ok(null)).toMatchOk(null);
  });

  it("toMatchErr matches Err(undefined) and Err(null)", () => {
    expect(err(undefined)).toMatchErr(undefined);
    expect(err(null)).toMatchErr(null);
  });

  it("toBeOk / toBeErr still classify Ok(undefined) / Err(null)", () => {
    expect(ok(undefined)).toBeOk();
    expect(err(null)).toBeErr();
  });
});
