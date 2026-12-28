# @chejholloway/result-guard

![NPM Version](https://img.shields.io/npm/v/@chejholloway/result-guard/latest.svg) ![License](https://img.shields.io/npm/l/@chejholloway/result-guard.svg) ![Node Support](https://img.shields.io/badge/node-%3E%3D20-success.svg) ![pnpm Support](https://img.shields.io/badge/pnpm-%3E%3D9-success.svg) ![Vitest](https://img.shields.io/badge/test-vitest-blue.svg) ![Jest](https://img.shields.io/badge/test-jest-blue.svg) ![TypeScript](https://img.shields.io/badge/%F0%9F%94%A7-strict-purple.svg)

Rust-like `Result`-based error handling for JS/TS, built on [neverthrow](https://github.com/supermacro/neverthrow) instead of reimplementing it.

## The problem

`throw` is invisible to the type system. A function's signature says nothing about what it can fail with, or whether it can fail at all — you find out at runtime, usually in production, usually from a stack trace with no context. Nothing forces the caller to handle the failure case. `try/catch` works, but it doesn't compose: wrap three async calls and you either nest three `try/catch` blocks or write one giant one that can't tell which call actually failed.

JS can't give you that at the language level. But it can get close: return failures as values instead of throwing them, compose them without branching at every step, and use tooling to catch the one thing the type system alone can't enforce — someone dropping a `Result` on the floor and never checking it. That's what this is.

## What's here

Three packages, independently usable (all published under the `@chejholloway` npm scope):

| Package | What it does |
| --- | --- |
| [`@chejholloway/result-guard`](./packages/core) | `guard()` wraps a throwing function so it returns `Result`/`ResultAsync` instead. `@ResultGuard()` is the same thing as a class method decorator. |
| [`@chejholloway/result-guard-vitest`](./packages/vitest) | Vitest **and** Jest matchers for `Result` values: `toBeOk`, `toBeErr`, `toMatchOk`, `toMatchErr`. |
| `@chejholloway/eslint-plugin-result-guard` | ESLint rules: `no-unhandled-result` flags a `Result`/`ResultAsync` value that's silently dropped instead of checked or explicitly discarded, and `no-unchecked-result-access` flags reading its value or error before checking which one it holds. |

## Intended audience

- **Application and library authors** who want typed, composable error handling in TS/JS without rewriting every throwing call site by hand. You keep your existing `throw`-based code (or third-party code you don't control) and wrap it at the boundary with `guard()`.
- **Teams standardizing on [`neverthrow`](https://github.com/supermacro/neverthrow)** who want the missing ergonomics layer: correct sync/async type inference, a class-method decorator, test matchers, and lint rules that enforce "don't drop a `Result`, and check it before you read it".
- **Maintainers migrating a legacy codebase** — the bundled **codemod** rewrites throw-based functions into `Result`-returning ones so adoption isn't all manual.
- **Not** for you if you want a full effect/validation system, or if you need generator/async-generator guarding (explicitly out of scope — see [Scope & Limitations](#scope--limitations)).

## Quick start

```sh
pnpm add @chejholloway/result-guard
pnpm add -D @chejholloway/result-guard-vitest   # if you use Vitest or Jest
pnpm add -D @chejholloway/eslint-plugin-result-guard @typescript-eslint/parser eslint
```

### Guard a throwing function

```ts
import { guard } from "@chejholloway/result-guard";

async function callPaymentGateway(orderId: string) {
  const res = await fetch(`https://payments.example.com/charge/${orderId}`);
  if (!res.ok) throw new Error(`gateway returned ${res.status}`);
  return res.json();
}

const guardedCharge = guard(callPaymentGateway);
const result = await guardedCharge(orderId);

result.match(
  (charge) => console.log("charged", charge),
  (error) => console.error("failed:", error.kind === "error" ? error.message : "unknown failure")
);
```

No `try/catch`. One `await`, one `.match()`. `error` is typed — `guard()` defaults to a small `DefaultGuardError` shape (`{ kind: "error", name, message, cause }` or `{ kind: "unknown", cause }`) rather than bare `unknown`, and you can fully replace that with your own typed errors by passing a second argument: `guard(fn, mapError)`.

### Class method decorator

```ts
import { ResultGuard } from "@chejholloway/result-guard";

class Repo {
  @ResultGuard()
  static load(id: string) {
    if (!id) throw new Error("missing id");
    return { id };
  }
}
```

`@ResultGuard()` uses the TC39 stage-3 decorator shape (`experimentalDecorators: false`).

### Matchers (Vitest or Jest)

```ts
import "@chejholloway/result-guard-vitest"; // registers toBeOk/toBeErr/... (Vitest setupFiles)
// or, for Jest: setupFilesAfterEnv: ["@chejholloway/result-guard-vitest/jest.setup.cjs"]

expect(guarded()).toBeOk();
expect(guarded()).toMatchOk({ id: 1 });
expect(guardedErr()).toBeErr();
```

### ESLint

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

## How it compares

These tools solve different problems, and several work together.

| | What it is | Reach for it when |
| --- | --- | --- |
| [neverthrow](https://github.com/supermacro/neverthrow) | The `Result` and `ResultAsync` types, with `map`, `andThen` and `match` | You want typed errors and are happy to write the wrappers yourself |
| **result-guard** | Tools around neverthrow: `guard()`, a decorator, test matchers, ESLint rules and a codemod | You're moving code that throws over to neverthrow |
| [zod](https://zod.dev) | Runtime validation of data against a schema | You need to check that input has the right shape. Use it inside a guarded function |
| [Effect](https://effect.website) | A full framework: typed errors plus dependencies, concurrency, retries and more | You want one system for the whole app, and the team is up for learning it |

You may not need result-guard. neverthrow's own `Result.fromThrowable` and `ResultAsync.fromPromise` cover the basics of `guard()`, and it uses neverthrow's types, so you can add it or drop it one function at a time.

For linting, [eslint-plugin-neverthrow](https://www.npmjs.com/package/eslint-plugin-neverthrow) also catches unhandled Results. Its last release was in 2022.

## Design decisions, and why

**The wrapper isn't the point — `neverthrow` already ships `fromThrowable`/`fromPromise` that do most of this.** This library's actual job is getting the *type inference* right on top of that (sync stays `Result`, async becomes `ResultAsync`, nothing gets silently forced into a `Promise` it wasn't) and shipping the ergonomics layer around it: the decorator, the matchers, the lint rule.

**The decorator is sugar, not the primary API.** Decorators only attach to class methods, and most modern TS is written as plain functions. `guard()` works on both; `@ResultGuard()` is a thin adapter over it for class-based code.

**Default errors stay honest.** The only thing genuinely inferable from an arbitrary `catch (e)`, with no knowledge of the call site, is whether `e` was a real `Error` instance. `DefaultGuardError` stops exactly there. It does not try to guess whether something was a validation error, a network error, or a database error from shape or message content — a library that claims to infer that from a generic wrapper is either overfitting to one framework's exceptions or handing you a type that looks more precise than it is.

**The lint rule is where "Rust-like" is actually earned.** TypeScript's type system won't force anyone to look at the `Err` branch — there's no equivalent of `#[must_use]`. `no-unhandled-result` and `no-unchecked-result-access` are the enforcement mechanism for that.

## Scope & Limitations

### `guard()` is strict and value-honest

`guard()` **does not** flatten or re-wrap a value it's already given as a `Result`, and it **does not** unwrap a `Result` that is *thrown*. The spec-literal contract:

- Returning a `Result`/`ResultAsync` from the wrapped function passes it through as that function's *value* — `guard(guard(fn))` is `Result<Result<T, E1>, E2>`, not a flattened `Result<T, ...>`.
- Throwing a `Result` returns it **verbatim** — `throw ok(1)` yields `Ok(1)`; `throw err(x)` yields `Err(x)`. The thrown `Result`'s own type is carried through; it is never re-wrapped in a default-shaped `Err`.

This is deliberate: double-guarding and throwing-`Result` are explicit and type-honest rather than silently nested. See [`STATUS.md`](./STATUS.md) for the audit.

### Generators / async generators (out of scope for v1)

`guard()` is for plain functions (sync or async) and class methods. It is **not** special-cased for generators or async generators — passing a generator function wraps the generator object as `Ok(theGenerator)`, it does not iterate or await it. That's a deliberate v1 non-goal, not an oversight: generator control flow (lazy `yield`, iteration, `next()`-driven stepping) doesn't map onto a single `Result`/`ResultAsync` the way a function's return value does, and `guard(fn)`'s whole job is "wrap the return value." If you need to guard generator-based code, call `.next()` (or iterate) explicitly and `guard()` the step function. The test in `packages/core/test/guard.edge.test.ts` locks this behavior.

### What the lint rules can't see

Both rules rely on TypeScript types. A Result typed as `any` isn't recognized, and a function that returns `Promise<Result<T, E>>` (rather than `ResultAsync`) isn't flagged when you forget to await it.

## Codemod

A CLI rewrites functions that throw into functions that return a `Result`: `throw x` becomes `return err(x)`, `return v` becomes `return ok(v)`, and the body is wrapped in a `try/catch` that returns `err(e)`.

It converts function declarations and functions assigned to a variable, and only if they contain a `throw` they don't catch themselves. Inline callbacks, class methods and generators are left alone. Review the output before shipping: callers now get a `Result`, and the two ESLint rules help you find the ones that ignore it.

```sh
pnpm run codemod path/to/module.ts path/to/module.guarded.ts
```

It isn't published to npm, so clone this repo to run it. The output calls `ok(...)`/`err(...)`; add `import { ok, err } from "@chejholloway/result-guard"` (or `neverthrow`) to the result, then adjust signatures to `Result<T, ...>` by hand.

## Testing

Two runners, one suite. The **same** matcher tests run under Vitest and Jest (the vitest package ships a `jest.setup.cjs` so Jest consumers get identical assertions).

| Suite | Count | Command |
| --- | --- | --- |
| Core (`guard()`, `@ResultGuard()`, type-only tests) | 27 | `pnpm --filter @chejholloway/result-guard test` |
| ESLint plugin rules | 47 | `pnpm --filter @chejholloway/eslint-plugin-result-guard test` |
| Matchers (Vitest) | 19 | `pnpm --filter @chejholloway/result-guard-vitest test` |
| Matchers (Jest) | 19 | `pnpm --filter @chejholloway/result-guard-vitest test:jest` |
| Codemod | 15 | `pnpm run test:codemod` |
| **Total** | **127** | `pnpm run test` (all suites except Jest, + typecheck) |

`pnpm run test` runs every Vitest suite and typecheck; the 19 matcher tests are additionally exercised under Jest. CI gates on all of them (see [`.github/workflows/ci.yml`](./.github/workflows/ci.yml)).

## Publishing

Releases are cut from `main`:

1. Ensure the checklist is green: `pnpm run test` (runs all Vitest suites **and** typecheck; the matcher suite also runs under Jest via `pnpm --filter @chejholloway/result-guard-vitest test:jest`), `pnpm run build`, `pnpm run lint`.
2. Bump versions: `pnpm -r exec npm version <patch|minor|major> --git-tag-version false`, then commit.
3. Tag & push: `git tag vX.Y.Z && git push origin main && git push origin vX.Y.Z`.
4. Publish: `pnpm -r publish --access public`.
5. Before publishing, `prepublishOnly` verifies the **published tarballs** (not just the source): `scripts/verify-published-artifacts.js` packs each package, installs from the tarball in a clean dir, and runs smoke tests to confirm `dist/` behaves like the source tests did.

`CHANGELOG.md` is generated from `git log` since the last tag via `pnpm run changelog`.

## Status

All three packages are fully tested and green — see [`STATUS.md`](./STATUS.md) for exactly what's verified, the edge-case audit, what tradeoffs were made deliberately, and what isn't built yet. For copy-paste usage patterns, see [`USAGE.md`](./USAGE.md).

## API Documentation

Full API documentation is available here: [Generated docs](./docs/api).

- [`guard()` function](./docs/api/index.html)
- [`@ResultGuard()` decorator](./docs/api/functions/ResultGuard.html)
- [`DefaultGuardError` type](./docs/api/index.html)
- [`MapError` type](./docs/api/index.html)

Generate the docs locally with `pnpm docs:generate` and serve them with `pnpm docs:serve`.

## Topics

`result-type` • `error-handling` • `typescript` • `functional-programming` • `guard-pattern` • `rust-result` • `eslint-plugin` • `codemod` • `jest` • `vitest` • `strict-mode` • `monorepo` • `spec-literal` • `a11y`

## License

MIT
