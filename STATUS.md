# Status

## packages/core — verified, all green

`pnpm --filter result-guard test` (24 tests: guard.test.ts, guard.test-d.ts,
decorator.test.ts, guard.edge.test.ts, decorator.edge.test.ts)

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

### Edge-case audit (this session) — `packages/core`

Written as failing tests first, then fixed. See `guard.edge.test.ts` /
`decorator.edge.test.ts`.

**Fixed / real gaps found and closed:**

- **Non-native thenables.** `guard()` checked `raw instanceof Promise`, so a custom
  thenable (Bluebird, other Promise/A+ impls, or a hand-rolled `{ then() {} }`) was
  wrapped as `Ok(theThenable)` and never awaited. Now duck-typed via `isThenable()`
  (callable `.then`), so any thenable is awaited and unwrapped through `fromPromise`.
  A new `PromiseLike<T>` overload means a fn returning a custom thenable is typed as
  `ResultAsync<T, E>` rather than `Result<TheThenable>`.
- **A function that *throws* a `Result` is now preserved.** Previously
  `throw err(...)` was run through `mapError`, yielding `Err(mapError(thatResult))` and
  burying the real error inside a default-shaped `cause`. The catch now detects a thrown
  `Result` (via `isResultLike`) and returns `err(thrown)` directly.
- **`mapError` throwing is now contained.** An exception inside the caller's `mapError`
  used to escape `guard()` entirely (sync path) or surface as an unhandled rejection
  (async path) — defeating the point. Both paths now route through `safeMapError()`,
  which falls back to the default mapping so `guard()` always returns an `Err`.
- **Async double-guarding no longer double-wraps.** `guard(guard(fn))` where the inner
  fn is async returned `Ok(ResultAsync)` because `ResultAsync` is a thenable but lacks
  `isOk`, so neither the `instanceof Promise` nor the `isResultLike` branch caught it.
  The thenable duck-type fix above routes it through `fromPromise(...).andThen(flatten)`,
  so it stays single-wrapped. Sync double-guarding already passed through correctly.

**Confirmed not a bug (tests added to lock behavior):**

- `@ResultGuard()` on **static methods** binds `this` correctly (the decorator treats
  `Counter.double` the same as an instance method; `context.kind === "method"` is true
  for both).
- `@ResultGuard()` on **private methods** (`#method`) works under stage-3 decorators.
- **Generators / async generators** are intentionally NOT special-cased (see README
  "Scope" note). A generator function is wrapped as `Ok(theGenerator)` today; this is a
  documented v1 non-goal, not a silent gap. `guard.edge.test.ts` asserts the current
  behavior so it can't drift unnoticed.

## packages/vitest — verified, all green

`pnpm --filter result-guard-vitest test` (19 tests: matchers.test.ts, matchers.edge.test.ts)

- toBeOk / toBeErr / toMatchOk / toMatchErr, tested against real `guard()` output.
- Confirmed `ResultAsync` has no synchronous `isOk`/`isErr`, so the matcher gives a
  specific "did you forget to await" message instead of a generic assertion failure
  when someone passes an un-awaited ResultAsync directly.
- **New (this session, edge-case audit):** negation works — `.not.toBeOk()` on an `Err`
  and `.not.toBeErr()` on an `Ok` pass, with sane failure messages
  (`expected Result not to be Ok` / `... not to be Err`) when the assumption is wrong.
- **New (this session):** asymmetric matcher usage confirmed working. `expect.toBeOk()`,
  `expect.toBeErr()`, `expect.toMatchOk(...)`, `expect.toMatchErr(...)` are usable inside
  other matchers (e.g. `expect({ result }).toEqual({ result: expect.toBeOk() })`). The
  `AsymmetricMatchersContaining` declaration in `matchers.ts` is therefore accurate and
  stays. Note: `toMatchOk`/`toMatchErr` do **full** deep equality (use
  `expect.objectContaining` for partial matches), so the asymmetric argument must match
  the value exactly.
- **New (this session):** `Ok(undefined)`, `Ok(null)`, `Err(undefined)`, `Err(null)`
  boundaries verified for `toMatchOk`/`toMatchErr` and `toBeOk`/`toBeErr`.

**Test-infra fix (this session):** the vitest package depends on the unbuilt
`result-guard` workspace package (`main` points at `./dist`). `packages/vitest/vitest.config.ts`
now adds a Vite `resolve.alias` mapping `result-guard` → `../core/src/index.ts`, so the
matcher tests run against current `core` source with no build step. (Without this, the
suite failed to resolve `result-guard` in a fresh checkout.) Publishing still relies on
`./dist` after `pnpm -r run build`.

## packages/eslint-plugin — verified, all green

`pnpm --filter eslint-plugin-result-guard test` (13 tests: no-unhandled-result.test.ts)

- `no-unhandled-result.ts`: flags a bare `Result`/`ResultAsync`/`Ok`/`Err`-typed
  expression statement that isn't checked, chained, awaited-and-checked, or
  explicitly discarded with `void`.
- Checks for `Ok`/`Err` symbol names too, not just the `Result`/`ResultAsync` union
  alias, because `ok("done")` infers as `Ok<string, never>`, not `Result<...>` — a
  version that only checked the alias would miss the most literal version of the bug
  it exists to catch. Known tradeoff: name-based heuristic, not import-verified, so a
  codebase with its own unrelated `Ok`/`Err`-named type could false-positive.
  Acceptable for v1, worth revisiting.
- **New (this session, edge-case audit) — three previously-missed shapes now caught:**
  - A type-asserted drop: `doWork() as any;` — the rule now unwraps `TSAsExpression`
    (and `TSNonNullExpression` / `ParenthesizedExpression`) to the inner call. `as any`
    is exactly what someone reaches for to silence the dropped-Result error, so the
    rule must look through it.
  - An optional call: `doWork?.();` — optional chaining parses as a `ChainExpression`
    around the `OptionalCallExpression`; the rule now peels `ChainExpression` and treats
    the inner call like any other.
  - A comma sequence: `doWork(), other();` — each element of a `SequenceExpression` is
    now checked independently, so a `Result` dropped anywhere in the sequence is flagged.
  - For union-resulting expressions (e.g. optional chaining widens to
    `Result<...> | undefined`), `resultTypeName()` now also inspects union constituents
    (recursively, since `Result` itself is an `Ok | Err` union) after preferring the
    top-level alias name.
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
- **Generators / async generators in `guard()`.** Out of scope for v1 (see README
  "Scope"). A generator fn is wrapped as `Ok(theGenerator)`; if you need to guard
  generator-based code, call `.next()` / iterate explicitly and guard the step function.
