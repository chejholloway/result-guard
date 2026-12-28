# @chejholloway/eslint-plugin-result-guard

ESLint rules for [neverthrow](https://github.com/supermacro/neverthrow) `Result` and `ResultAsync` values:

- **`no-unhandled-result`** flags a Result that is dropped without being looked at.
- **`no-unchecked-result-access`** flags reading a Result's value or error before checking which one it holds.

TypeScript won't force you to look at the `Err` branch; there's nothing like Rust's `#[must_use]`. These rules are that enforcement.

## Install

```bash
npm install -D @chejholloway/eslint-plugin-result-guard @typescript-eslint/parser
```

You also need ESLint 9 or newer and TypeScript 5 or newer.

## Usage

```js
// eslint.config.js
import tsParser from "@typescript-eslint/parser";
import resultGuard from "@chejholloway/eslint-plugin-result-guard";

export default [
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: tsParser,
      parserOptions: { projectService: true },
    },
    plugins: { "result-guard": resultGuard },
    rules: {
      "result-guard/no-unhandled-result": "error",
      "result-guard/no-unchecked-result-access": "error",
    },
  },
];
```

`projectService` turns on type-aware linting, which both rules need: they look at the TypeScript type of each expression, not just its syntax. Your `tsconfig.json` must include the files you lint and have `strict` on.

## `no-unhandled-result`

```ts
doWork(id); // flagged: nobody looks at the Result

const result = doWork(id); // fine: captured for later
void doWork(id); // fine: discarded on purpose
doWork(id).match(onOk, onErr); // fine: handled
```

It recognizes Results by type name (`Result`, `ResultAsync`, `Ok`, `Err`), so an unrelated type of yours with one of those names is flagged too.

## `no-unchecked-result-access`

Checks `.value`, `.error`, `._unsafeUnwrap()` and `._unsafeUnwrapErr()`, including destructuring.

```ts
const result = doWork(id);

result._unsafeUnwrap(); // flagged: may throw
(result as Ok<User, Error>).value; // flagged: a cast is not a check

if (result.isErr()) return result.error; // fine
result.value; // fine: it can only be Ok here
```

It uses TypeScript's own narrowing, so any check TypeScript understands counts: `isOk()`, `isErr()`, early returns, ternaries, `instanceof`, or a check stored in a `const`.

TypeScript already reports a plain unchecked `result.value` as a type error. What it lets through is `_unsafeUnwrap()` and anything behind a cast, and that's what this rule is for.

Tests often call `_unsafeUnwrap()` on purpose. To allow it there, add this after the block above:

```js
{
  files: ["**/*.test.ts"],
  rules: { "result-guard/no-unchecked-result-access": "off" },
}
```

A value typed `any` can't be recognized as a Result, so it isn't checked.

## License

MIT
