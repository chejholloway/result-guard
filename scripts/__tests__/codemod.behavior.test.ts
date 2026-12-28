import { describe, it, expect } from "vitest";
import * as ts from "typescript";
import { err, ok, type Result } from "../../packages/core/src/index";
import { transformSource } from "../codemod";

/** Runs the codemod on `source`, then evaluates `expression` against the result. */
function run<T>(source: string, expression: string): T {
  const js = ts.transpile(transformSource(source), { target: ts.ScriptTarget.ES2022 });
  return new Function("ok", "err", `${js}\nreturn ${expression};`)(ok, err) as T;
}

describe("codemod behavior", () => {
  it("leaves callbacks inside a converted function alone", () => {
    const source = `function total(items) {
      if (items.length === 0) throw new Error("empty");
      const prices = items.map((item) => { return item.price; });
      return prices.reduce((a, b) => a + b, 0);
    }`;
    expect(run<Result<number, Error>>(source, "total([{ price: 2 }, { price: 3 }])")).toEqual(ok(5));
    expect(run<Result<number, Error>>(source, "total([])").isErr()).toBe(true);
  });

  it("turns a throw inside a callback into Err", () => {
    const source = `function check(items) {
      if (!items) throw new Error("none");
      items.forEach((item) => { if (item < 0) throw new Error("negative"); });
      return "fine";
    }`;
    expect(run<Result<string, Error>>(source, "check([1])")).toEqual(ok("fine"));
    expect(run<Result<string, Error>>(source, "check([-1])")).toEqual(err(new Error("negative")));
  });

  it("keeps an existing try/catch fallback working", () => {
    const source = `function read(raw) {
      if (raw === undefined) throw new Error("missing");
      try { if (!raw) throw new Error("blank"); return JSON.parse(raw); } catch { return "fallback"; }
    }`;
    expect(run<Result<unknown, Error>>(source, `read("")`)).toEqual(ok("fallback"));
    expect(run<Result<unknown, Error>>(source, `read("7")`)).toEqual(ok(7));
    expect(run<Result<unknown, Error>>(source, "read()").isErr()).toBe(true);
  });

  it("turns a rejected promise into Err", async () => {
    const source = `async function load(id, get) {
      if (!id) throw new Error("missing id");
      return get(id);
    }`;
    const good = await run<Promise<Result<string, Error>>>(source, `load("1", async () => "user")`);
    const bad = await run<Promise<Result<string, Error>>>(source, `load("1", async () => { throw new Error("down"); })`);
    expect(good).toEqual(ok("user"));
    expect(bad).toEqual(err(new Error("down")));
  });

  it("returns a Result from every path", () => {
    const source = `function save(x, log) {
      if (x < 0) throw new Error("negative");
      if (x > 10) return;
      log(x);
    }`;
    expect(run<Result<void, Error>>(source, "save(1, () => 'logged')")).toEqual(ok(undefined));
    expect(run<Result<void, Error>>(source, "save(11, () => 'logged')")).toEqual(ok(undefined));
  });

  it("does not add a second return when every path already exits", () => {
    const out = transformSource(
      `function f(x) { if (x) { return 1; } else { throw new Error("no"); } }`,
    );
    expect(out).not.toContain("undefined");
  });

  it.each([
    ["a function that never throws", `const double = (n) => n * 2;`],
    ["a function whose throws are all caught", `function f() { try { throw 1; } catch { return 2; } }`],
    ["an inline callback", `app.get("/", (req) => { if (!req) throw new Error("x"); });`],
    ["a generator", `function* ids() { yield 1; throw new Error("done"); }`],
    ["a class method", `class A { run() { throw new Error("x"); } }`],
  ])("does not touch %s", (_name, source) => {
    expect(transformSource(source)).not.toMatch(/\b(ok|err)\(/);
  });

  it("converts function expressions assigned to a variable", () => {
    const source = `const f = function (x) { if (!x) throw new Error("no"); return x; };`;
    expect(run<Result<number, Error>>(source, "f(1)")).toEqual(ok(1));
  });
});
