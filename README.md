# result-guard

Rust-like `Result`-based error handling for JS/TS, built on [neverthrow](https://github.com/supermacro/neverthrow) instead of reimplementing it.

## The problem

`throw` is invisible to the type system. A function's signature says nothing about what it can fail with, or whether it can fail at all — you find out at runtime, usually in production, usually from a stack trace with no context. Nothing forces the caller to handle the failure case. `try/catch` works, but it doesn't compose: wrap three async calls and you either nest three `try/catch` blocks or write one giant one that can't tell which call actually failed.

I've been learning Rust on the side, and the thing that's actually stuck with me isn't the borrow checker, it's `Result<T, E>`. A function that can fail says so in its return type. The compiler won't let you touch the success value without handling the failure first. There's no ambiguity about what "handling an error" even means — you either match on it or you don't compile.

JS can't give you that at the language level. But it can get close: return failures as values instead of throwing them, compose them without branching at every step, and use tooling to catch the one thing the type system alone can't enforce — someone dropping a `Result` on the floor and never checking it. That's what this is.

## What's here

Three packages, independently usable:

| Package | What it does |
| --- | --- |
| [`result-guard`](./packages/core) | `guard()` wraps a throwing function so it returns `Result`/`ResultAsync` instead. `@ResultGuard()` is the same thing as a class method decorator. |
| [`result-guard-vitest`](./packages/vitest) | Vitest matchers for `Result` values: `toBeOk`, `toBeErr`, `toMatchOk`, `toMatchErr`. |
| `eslint-plugin-result-guard` | An ESLint rule, `no-unhandled-result`, that flags a `Result`/`ResultAsync` value that's silently dropped instead of checked or explicitly discarded. |

## Quick example

Code you don't control (or don't want to rewrite) still throws:

```ts
async function callPaymentGateway(orderId: string) {
  const res = await fetch(`https://payments.example.com/charge/${orderId}`);
  if (!res.ok) throw new Error(`gateway returned ${res.status}`);
  return res.json();
}
```

Wrap it once, and it joins the same composable world as everything else built on `neverthrow`:

```ts
import { guard } from "result-guard";

const guardedCharge = guard(callPaymentGateway);

const result = await guardedCharge(orderId);

result.match(
  (charge) => console.log("charged", charge),
  (error) => console.error("failed:", error.kind === "error" ? error.message : "unknown failure")
);
```

No `try/catch`. One `await`, one `.match()`. `error` is typed — `guard()` defaults to a small `DefaultGuardError` shape (`{ kind: "error", name, message, cause }` or `{ kind: "unknown", cause }`) rather than bare `unknown`, and you can fully replace that with your own typed errors by passing a second argument: `guard(fn, mapError)`.

## Design decisions, and why

**The wrapper isn't the point — `neverthrow` already ships `fromThrowable`/`fromPromise` that do most of this.** This library's actual job is getting the *type inference* right on top of that (sync stays `Result`, async becomes `ResultAsync`, nothing gets silently forced into a `Promise` it wasn't) and shipping the ergonomics layer around it: the decorator, the matchers, the lint rule.

**The decorator is sugar, not the primary API.** Decorators only attach to class methods, and most modern TS is written as plain functions. `guard()` works on both; `@ResultGuard()` is a thin adapter over it for class-based code.

**Default errors stay honest.** The only thing genuinely inferable from an arbitrary `catch (e)`, with no knowledge of the call site, is whether `e` was a real `Error` instance. `DefaultGuardError` stops exactly there. It does not try to guess whether something was a validation error, a network error, or a database error from shape or message content — a library that claims to infer that from a generic wrapper is either overfitting to one framework's exceptions or handing you a type that looks more precise than it is.

**The lint rule is where "Rust-like" is actually earned.** TypeScript's type system won't force anyone to look at the `Err` branch — there's no equivalent of `#[must_use]`. `no-unhandled-result` is the enforcement mechanism for that. It currently catches the clean case (a `Result` dropped as a bare statement) and not the sneakier one (captured in a variable, never checked before an unsafe `.value` access) — that needs real control-flow analysis and is scoped as a later, separate rule.

## Scope

`guard()` is for plain functions (sync or async) and class methods. It is **not**
special-cased for generators or async generators — passing a generator function wraps the
generator object as `Ok(theGenerator)`, it does not iterate or await it. That's a
deliberate v1 non-goal, not an oversight: generator control flow (lazy `yield`, iteration,
`next()`-driven stepping) doesn't map onto a single `Result`/`ResultAsync` the way a
function's return value does, and `guard(fn)`'s whole job is "wrap the return value."
If you need to guard generator-based code, call `.next()` (or iterate) explicitly and
`guard()` the step function. See `STATUS.md` for the test that locks this behavior.

## Status

All three packages are fully tested and green — see [`STATUS.md`](./STATUS.md) for exactly what's verified, what tradeoffs were made deliberately, and what isn't built yet.

## License

MIT
