import { describe, it, expect } from "vitest";
import { ResultGuard } from "../src/decorator";

describe("@ResultGuard edge cases", () => {
  it("binds `this` correctly for static methods", () => {
    class Counter {
      static multiplier = 2;
      @ResultGuard()
      static double(n: number) {
        return n * Counter.multiplier;
      }
    }
    const result = Counter.double(3);
    expect(result.isOk()).toBe(true);
    if (result.isOk()) expect(result.value).toBe(6);
  });

  it("works on private class methods", () => {
    class Secret {
      @ResultGuard()
      #compute(n: number) {
        if (n < 0) throw new Error("neg");
        return n * 2;
      }
      run(n: number) {
        return this.#compute(n);
      }
    }
    const s = new Secret();
    const ok = s.run(4);
    expect(ok.isOk()).toBe(true);
    if (ok.isOk()) expect(ok.value).toBe(8);

    const bad = s.run(-1);
    expect(bad.isErr()).toBe(true);
  });
});
