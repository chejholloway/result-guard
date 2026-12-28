# Usage

Practical, copy-paste usage for `@chejholloway/result-guard`. For the rationale and
package overview, see [README.md](./README.md); for what's verified and the edge-case
audit, see [STATUS.md](./STATUS.md).

## Install

```sh
pnpm add @chejholloway/result-guard
# matchers (pick the runner you use)
pnpm add -D @chejholloway/result-guard-vitest
# lint rule
pnpm add -D @chejholloway/eslint-plugin-result-guard eslint
```

## 1. Wrap a throwing function

`guard()` infers `Result` for sync functions and `ResultAsync` for async ones, and lets
you supply a `mapError` to fully control the `Err` type.

```ts
import { guard, type DefaultGuardError } from "@chejholloway/result-guard";

const parse = guard((json: string) => JSON.parse(json));
//    ^? (json: string) => Result<unknown, DefaultGuardError>

const user = await guard(async (id: string) => {
  const r = await fetch(`/users/${id}`);
  if (!r.ok) throw new Error(`status ${r.status}`);
  return r.json() as { id: string };
})(id);
//  ^? ResultAsync<{ id: string }, DefaultGuardError>
```

### Custom error type

```ts
type ParseError = { kind: "parse-error"; cause: unknown };
const parse = guard(
  (json: string) => JSON.parse(json),
  (e): ParseError => ({ kind: "parse-error", cause: e })
);
//    ^? (json: string) => Result<unknown, ParseError>
```

## 2. Class method decorator

Uses TC39 stage-3 decorators (`experimentalDecorators: false`).

```ts
import { ResultGuard } from "@chejholloway/result-guard";

class UserService {
  @ResultGuard()
  static async byId(id: string) {
    if (!id) throw new Error("missing id");
    return { id };
  }
}
```

## 3. Matchers — Vitest

```ts
// vitest.config.ts
export default defineConfig({
  test: { setupFiles: ["@chejholloway/result-guard-vitest"] },
});
```

```ts
import { guard } from "@chejholloway/result-guard";

expect(guard((x: number) => x).toBeOk());
expect(guard((x: number) => { if (x < 0) throw new Error("neg"); return x })()).toBeErr();
expect(guarded()).toMatchOk({ id: 1 });
expect(guardedErr()).toMatchErr({ kind: "parse-error" });

// negation + asymmetry also work
expect(guardedErr()).not.toBeOk();
expect({ result: ok(1) }).toEqual({ result: expect.toBeOk() });
```

## 4. Matchers — Jest

```js
// jest.config.cjs
module.exports = {
  setupFilesAfterEnv: ["@chejholloway/result-guard-vitest/jest.setup.cjs"],
  // so `import { describe, it, expect } from "vitest"` test files run under Jest:
  moduleNameMapper: {
    "^@chejholloway/result-guard$": "<rootDir>/../core/src/index.ts",
    "^vitest$": "<rootDir>/vitest-shim.cjs",
  },
};
```

The same `*.test.ts` files run under both runners — `pnpm test` (Vitest) and
`pnpm test:jest` (Jest).

## 5. ESLint

```js
// eslint.config.js (flat config)
import tsParser from "@typescript-eslint/parser";
import resultGuard from "@chejholloway/eslint-plugin-result-guard";

export default [
  {
    files: ["**/*.ts"],
    languageOptions: { parser: tsParser, parserOptions: { projectService: true } },
    plugins: { "result-guard": resultGuard },
    rules: {
      "result-guard/no-unhandled-result": "error",
      "result-guard/no-unchecked-result-access": "error",
    },
  },
];
```

`no-unhandled-result` flags a `Result`/`ResultAsync`/`Ok`/`Err` value dropped as a bare
statement:

```ts
doWork();              // ❌ error: unhandled Result
void doWork();         // ✅ explicitly discarded
const r = doWork();    // ✅ captured
```

`no-unchecked-result-access` flags reading the value or error before checking it:

```ts
r._unsafeUnwrap();                // ❌ error: may throw
if (r.isErr()) return r.error;    // ✅ checked
r.value;                          // ✅ can only be Ok here
```

## 6. Codemod (throw-based → Result)

```sh
pnpm run codemod src/legacy/charge.ts src/legacy/charge.guarded.ts
```

The transform turns `throw x` into `return err(x)`, `return v` into
`return ok(v)`, and wraps the body in `try/catch` returning `err(e)`. It only converts named
functions with a `throw` they don't catch; inline callbacks and class methods are left alone. The output emits
`ok(...)`/`err(...)` — add `import { ok, err } from "@chejholloway/result-guard"` (or
`neverthrow`) and adjust return types to `Result<T, ...>` by hand. Review before shipping.

## Do / Don't

**Do**
- Wrap at boundaries (I/O, parse, third-party code) and compose with `map`/`andThen`/`match`.
- Trust the inferred `Result`/`ResultAsync` and the default `DefaultGuardError` shape.
- Use the codemod to migrate legacy modules, then hand-tune signatures.

**Don't**
- Expect `guard(guard(fn))` to flatten — it's `Result<Result<...>, ...>` by design.
- Expect `throw ok(1)` to become `Err(ok(1))` — it yields `Ok(1)` by design.
- Expect generator/async-generator support — pass `Ok(theGenerator)`; iterate explicitly.
- Reach for `_unsafeUnwrap()` or a cast to get past a check — `no-unchecked-result-access` flags both.

## Sharing Error Mapping Across Your Codebase

If you want consistent error messages throughout your project, create a wrapper function that applies your `mapError` automatically:

```ts
// src/error-mapper.ts
import { guard, type MapError } from "@chejholloway/result-guard";

export const appGuard: <Args extends unknown[], T>(
  fn: (...args: Args) => T
) => ReturnType<typeof guard> = (fn) => guard(fn, appErrorMapper);

function appErrorMapper(error: unknown) {
  if (error instanceof TimeoutError) {
    return { kind: "error", message: "Request timed out", name: "TimeoutError", cause: error };
  }
  if (error instanceof ValidationError) {
    return { kind: "error", message: "Invalid input provided", name: "ValidationError", cause: error };
  }
  // Default: pass through with minimal transformation
  return { kind: "unknown", cause: error };
}
```

Now use it anywhere:

```ts
const result = appGuard(fetchUser)(userId); // No need to repeat mapError at every call site
```

This pattern gives you:
- **Centralized error handling** — one place to update messages
- **Type safety maintained** — generics flow through correctly
- **Testability** — mock `appErrorMapper` independently
- **Zero runtime overhead** — compiler optimizes the wrapper away

## Intended audience

`@chejholloway/result-guard` is for **TypeScript/JavaScript teams** who want typed,
composable error handling without rewriting every `throw` site by hand:

- App/library authors wrapping code they don't fully control (or legacy code) at the
  boundary with `guard()`.
- Teams standardizing on `neverthrow` who need the missing ergonomics: correct
  sync/async inference, a class decorator, test matchers (Vitest **and** Jest), and a
  lint rules that enforce "don't drop a `Result`, and check it before you read it".
- Maintainers migrating a codebase — the codemod removes most of the manual toil.

It is **not** a full effect/validation framework, and it intentionally omits
generator/async-generator guarding (see
[README.md](./README.md#scope--limitations)).
