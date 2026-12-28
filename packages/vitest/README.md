# @chejholloway/result-guard-vitest

Vitest and Jest matchers for asserting on [neverthrow](https://github.com/supermacro/neverthrow) `Result`/`ResultAsync` values.

## Install

```bash
npm install -D @chejholloway/result-guard-vitest
```

Add it to your Vitest config:

```ts
// vitest.config.ts
export default defineConfig({
  test: {
    setupFiles: ["@chejholloway/result-guard-vitest"],
  },
});
```

Or to your Jest config:

```js
// jest.config.js
module.exports = {
  setupFilesAfterEnv: ["@chejholloway/result-guard-vitest/jest.setup.cjs"],
};
```

## Usage

```ts
import { guard } from "@chejholloway/result-guard";

const guardedFetch = guard(fetchUser);

test("returns Ok for a valid id", async () => {
  const result = await guardedFetch("123");
  expect(result).toBeOk();
  expect(result).toMatchOk({ id: "123", name: "Alice" });
});

test("returns Err for an empty id", async () => {
  const result = await guardedFetch("");
  expect(result).toBeErr();
});
```

`toMatchOk`/`toMatchErr` compare the whole value. To match only part of it, use `expect.objectContaining(...)`.

If you pass an un-awaited `ResultAsync` directly, the matchers give you a specific error telling you to await it first, instead of a confusing generic assertion failure.

## License

MIT
