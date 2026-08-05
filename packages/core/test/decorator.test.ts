import { describe, it, expect } from "vitest";
import { ResultGuard } from "../src/decorator";

class UserService {
  @ResultGuard()
  async fetchUser(id: string) {
    if (!id) throw new Error("missing id");
    return { id, name: "Alice" };
  }

  @ResultGuard()
  parseConfig(raw: string) {
    return JSON.parse(raw) as { enabled: boolean };
  }
}

describe("@ResultGuard on class methods", () => {
  const svc = new UserService();

  it("wraps an async method and preserves `this` binding", async () => {
    const result = await svc.fetchUser("123");
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toEqual({ id: "123", name: "Alice" });
    }
  });

  it("converts a thrown error in an async method to Err", async () => {
    const result = await svc.fetchUser("");
    expect(result.isErr()).toBe(true);
  });

  it("wraps a synchronous method without forcing it async", () => {
    const result = svc.parseConfig('{"enabled":true}');
    expect(result).not.toBeInstanceOf(Promise);
    expect(result.isOk()).toBe(true);
  });

  it("throws at class-definition time if applied to something other than a method", () => {
    // TypeScript's own types steer people away from this, but plain-JS
    // consumers have no type checker, so the runtime check in the
    // decorator is the real backstop -- it should fail loudly at class
    // definition time, not silently produce a broken accessor.
    expect(() => {
      class Bad {
        @ResultGuard()
        accessor total = 0;
      }
      return Bad;
    }).toThrow(/can only be applied to class methods/);
  });
});
