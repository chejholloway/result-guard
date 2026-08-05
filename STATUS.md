# Status

## packages/core — verified, all green
`pnpm --filter result-guard test` (15 tests: guard.test.ts, guard.test-d.ts, decorator.test.ts)
- `guard()` correctly resolves to `Result` for sync fns and `ResultAsync` for async fns
  (verified at the type level via `expectTypeOf`, not just at runtime).
- Fixed a real double-wrap bug: an async guarded fn that internally returns another
  guarded async call's `ResultAsync` used to produce `Ok(Result(...))`. Fixed via
  `.andThen()` flattening in guard.ts — see the comment there before touching that block.
- `@ResultGuard()` decorator uses TC39 stage-3 decorator shape (`experimentalDecorators: false`),
  not the legacy API. Confirmed `this` binding and non-forced-async behavior on real classes.
- **New:** `guard(fn)` with no `mapError` now defaults to `DefaultGuardError`
  (`{ kind: "error", name, message, cause } | { kind: "unknown", cause }`) instead of
  bare `unknown`. See `default-error.ts` for why it deliberately stops at "was this a
  real Error instance" and doesn't try to guess domain-specific error categories.
  `@ResultGuard()`'s own default was updated to match — it delegates to `guard()`
  internally, so its generic default has to track guard()'s, or the declared type and
  the runtime shape drift apart, which is exactly the class of bug this project exists
  to prevent.

## packages/vitest — verified, all green
`pnpm --filter result-guard-vitest test` (9 tests)
- toBeOk / toBeErr / toMatchOk / toMatchErr, tested against real `guard()` output.
- Confirmed `ResultAsync` has no synchronous `isOk`/`isErr`, so the matcher gives a
  specific "did you forget to await" message instead of a generic assertion failure
  when someone passes an un-awaited ResultAsync directly.

## packages/eslint-plugin — verified, all green
`pnpm --filter eslint-plugin-result-guard test` (10 tests)
- `no-unhandled-result.ts`: flags a bare `Result`/`ResultAsync`/`Ok`/`Err`-typed
  expression statement that isn't checked, chained, awaited-and-checked, or
  explicitly discarded with `void`.
- Checks for `Ok`/`Err` symbol names too, not just the `Result`/`ResultAsync` union
  alias, because `ok("done")` infers as `Ok<string, never>`, not `Result<...>` — a
  version that only checked the alias would miss the most literal version of the bug
  it exists to catch. Known tradeoff: name-based heuristic, not import-verified, so a
  codebase with its own unrelated `Ok`/`Err`-named type could false-positive.
  Acceptable for v1, worth revisiting.
- **Fixed:** the RuleTester fixture-project wiring. The legacy `parserOptions.project`
  field kept reporting "TSConfig does not include this file" even with a broadened
  `include` glob. Resolved by switching to `parserOptions.projectService: true`
  (the newer, recommended API in `@typescript-eslint` 8.x) — no `allowDefaultProject`
  needed once the fixture's own tsconfig legitimately includes the fixture file. See
  `test/no-unhandled-result.test.ts` for the working config.
- Only handles the "value dropped as a bare statement" case. Does NOT catch
  `const r = doWork(); r.value` (captured but never checked before unsafe access) —
  that needs real flow analysis and was scoped out as a phase-2 rule
  (`no-unchecked-result-access` or similar).

## Not built yet
- Codemod to migrate an existing throw-based module to Result-returning functions.
- Jest / Karma support — intentionally deferred until Vitest support gets real usage.
- The `no-unchecked-result-access` flow-analysis rule (see eslint-plugin note above).
