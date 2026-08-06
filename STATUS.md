# Status

## packages/core — verified, all green

`pnpm --filter @chejholloway/result-guard test` (27 tests: guard.test.ts, guard.test-d.ts,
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
- **A function that *throws* a `Result` is preserved verbatim (spec-literal).** The
  catch detects a thrown `Result` (via `isResultLike`) and returns it **as-is** — so
  `throw ok(1)` yields `Ok(1)` and `throw err(x)` yields `Err(x)`, with the thrown
  `Result`'s own type carried through. It is never run through `mapError` and never
  re-wrapped in a default-shaped `Err`. (This supersedes the earlier "flatten"
  behavior that returned `err(thrown)`.)
- **`mapError` throwing is now contained.** An exception inside the caller's `mapError`
  used to escape `guard()` entirely (sync path) or surface as an unhandled rejection
  (async path) — defeating the point. Both paths now route through `safeMapError()`,
  which falls back to the default mapping so `guard()` always returns an `Err`.
- **Async double-guarding no longer double-wraps.** `guard(guard(fn))` where the inner
  fn is async returned `Ok(ResultAsync)` because `ResultAsync` is a thenable but lacks
  `isOk`, so neither the `instanceof Promise` nor the `isResultLike` branch caught it.
  The thenable duck-type fix above routes it through `fromPromise(...).andThen(passthrough)`,
  so it stays **single-wrapped** (one `ResultAsync` around the inner `ResultAsync`).
  Sync double-guarding already passed through correctly.
  **Spec-literal note:** `guard(guard(fn))` does **not** flatten to `Result<T, ...>` —
  the inner `Result` is the outer guard's *value*, so the type is
  `Result<Result<T, E1>, E2>`. This is the chosen, type-honest contract (see
  "Breaking change — spec-literal guard" below), locked by `guard.test-d.ts`.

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

`pnpm --filter @chejholloway/result-guard-vitest test` (19 tests: matchers.test.ts, matchers.edge.test.ts)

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
`@chejholloway/result-guard` workspace package (`main` points at `./dist`). `packages/vitest/vitest.config.ts`
now adds a Vite `resolve.alias` mapping `@chejholloway/result-guard` → `../core/src/index.ts`, so the
matcher tests run against current `core` source with no build step. (Without this, the
suite failed to resolve `result-guard` in a fresh checkout.) Publishing still relies on
`./dist` after `pnpm -r run build`.

## packages/eslint-plugin — verified, all green

`pnpm --filter @chejholloway/eslint-plugin-result-guard test` (14 tests: no-unhandled-result.test.ts, no-unchecked-result-access.test.ts)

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
    and `TSNonNullExpression` (`x!`) to the inner call. `as any`
    is exactly what someone reaches for to silence the dropped-Result error, so the
    rule must look through it. (Parentheses are dropped by the `@typescript-eslint`
    parser, so there is no `ParenthesizedExpression` node to unwrap.)
  - An optional call: `doWork?.();` — optional chaining parses as a `ChainExpression`
    around a `CallExpression` flagged `optional`; the rule now peels `ChainExpression`
    and treats the inner call like any other. (`@typescript-eslint` v8 has no separate
    `OptionalCallExpression` node type.)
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

## Breaking change — spec-literal guard (this release)

The guard wrap behavior was changed from "flatten" to **spec-literal** at the user's
explicit direction (the earlier `dfe0640` audit had flattened, treating it as a bug fix):

- `guard()` does **not** flatten a `Result`/`ResultAsync` it is given as input. A `Result`
  passes through as the guard's *value* (`guard(guard(fn))` is
  `Result<Result<T, E1>, E2>`; `guard(() => someResultAsync)` is `ResultAsync<ResultAsync<T, E1>, E2>`).
- A `Result` that is *thrown* is returned verbatim (`throw ok(1)` → `Ok(1)`), not
  re-wrapped as `Err`.

Rationale: double-guarding and throwing-`Result` are common, and silently nesting or
re-wrapping them hid the caller's actual type. The spec-literal contract makes both
explicit and type-honest. This is a **behavioral** change from the audited code, so the
type tests in `guard.test-d.ts` and the edge tests in `guard.edge.test.ts` were updated
accordingly and now lock the new contract. Status: **fixed / intentional**, landed in
this release (commit pending — see `CHANGELOG.md`).

## Completion work (this release)

**Packages renamed to the `@chejholloway/*` npm scope** (the unscoped `result-guard` name
is owned by another user on npm). `result-guard` → `@chejholloway/result-guard`,
`result-guard-vitest` → `@chejholloway/result-guard-vitest`,
`eslint-plugin-result-guard` → `@chejholloway/eslint-plugin-result-guard`. Package
`repository.url` fields were updated to `chejholloway`. The rules' `meta.docs.url`
was removed entirely — the per-rule markdown it linked to doesn't exist yet, so
pointing at it would 404 (see `no-unhandled-result.ts`). Each package gained a
`lint:self` script; the root gained `lint`, `prepublishOnly`, `codemod`, and
`changelog` scripts.

**Codemod (`scripts/codemod.ts`, `pnpm run codemod`).** Migrates throw-based functions in
a file into `Result`-returning functions: `throw x` → `return err(x)`, early
`return v` → `return ok(v)`, and the body is wrapped in `try/catch` returning `err(e)`.
Implemented with the TypeScript compiler API; it only touches function/arrow bodies and
never renames or removes code. Verified by `scripts/__tests__/codemod.test.ts`, which
transforms a fixture, asserts the output compiles (transpile) and behaves as
`Result`-returning functions (Ok on success, `Err` on throw), and snapshots the output.
Status: **built / tested**.

**Jest support (does not break Vitest).** `packages/vitest` now ships matchers for both
runners. The Vitest entry (`src/matchers.ts`) registers the shared matcher core
(`src/core.ts`); `jest.setup.cjs` is a **standalone CommonJS implementation** of the same
four matchers for Jest consumers — it duplicates the matcher bodies rather than importing
the TS core, because a `setupFilesAfterEnv` script can't `require()` TypeScript without a
build step. `jest.config.cjs` maps `@chejholloway/result-guard` → core source
and `vitest` → Jest globals, so the **same 19 tests** run under both runners. `pnpm test:jest`
runs them; CI runs Vitest and Jest in parallel. Status: **built / tested** (19 + 19 green).

**Flow-analysis rule scaffold (`no-unchecked-result-access`).** Registered in the plugin
(`packages/eslint-plugin/src/rules/no-unchecked-result-access.ts`) with `meta.messages.notImplemented`.
It does **not** perform real detection yet; it reports a clear "not implemented" message on
every file so enabling it fails loudly instead of passing vacuously. The intended detection
(`const r = doWork(); r.value;` where `r` may be `Err`) is documented in the test file and
README "Future work". Verified by `no-unchecked-result-access.test.ts`. Status: **scaffold
(phase 2)**.

**Generator non-goal locked.** `guard.edge.test.ts` asserts `guard(genFn)` →
`Ok(theGenerator)`; README "Scope & Limitations" documents it as an intentional v1
non-goal. Status: **confirmed / documented**.

**Changelog automation (`scripts/generate-changelog.ts`, `pnpm run changelog`).** Reads
`git log` since the last tag (or all commits if untagged) and injects a dated
`## Unreleased` section into `CHANGELOG.md` (idempotent). CI runs it and fails if the
changelog isn't updated for the release. Status: **built**.

**CI workflows (`.github/workflows/ci.yml`, `.github/workflows/release.yml`).** GitHub Actions
workflows: typecheck, lint, vitest (60 tests), jest (19 tests), build,
changelog idempotency check, published artifacts verification, and Windows codemod smoke test.
Release workflow includes verify gate before npm publish. Status: **merged (affb24e)**.

## Not built yet

- **The `no-unchecked-result-access` flow-analysis rule** — only the scaffold exists; the
  real control-flow pass (track whether a `Result` binding is checked before `.value`/`.error`
  access) is deferred to phase 2.
- **Karma (or other runners)** — Vitest + Jest are the supported matchers. Other runners
  deferred until there's demand.
- **Generators / async generators in `guard()`** remain out of scope for v1 (see README
  "Scope"). A generator fn is wrapped as `Ok(theGenerator)`; if you need to guard
  generator-based code, call `.next()` / iterate explicitly and guard the step function.

## Completion Log — 2026-08-05

### Audit Findings Resolved

| Finding | Severity | Resolution | Commit |
|---------|----------|------------|--------|
| F1 — Type-invalid node comparisons | HIGH | Replaced ParenthesizedExpression/OptionalCallExpression with correct AST types | 681d750 |
| F2 — ESLint config missing | HIGH | Created root eslint.config.mjs + lint:self scripts | 681d750 |
| F3 — Windows codemod CLI no-op | HIGH | Platform-agnostic path comparison in codemod.ts | 681d750 |
| F4 — Changelog not idempotent | MEDIUM | Fixed regex anchoring in generate-changelog.ts | 681d750 |
| F5 — Missing verify script | MEDIUM | Created scripts/verify-published-artifacts.js | 681d750 |
| F6 — Docs URL 404s | MEDIUM | Switched to RuleCreator.withoutDocs | 681d750 |
| F7 — Doc drift | LOW | Updated test counts + removed stale claims | 681d750 |

### Bonus Finding — Jest Config Leak

- **Issue:** `rewriteRelativeImportExtensions` from base tsconfig broke Jest output paths
- **Fix:** Added `rewriteRelativeImportExtensions: false` in jest.config.cjs
- **Commit:** 681d750

### Release Milestone

- **Version:** v0.1.1 (93d1a1f)
- **Packages published:** @chejholloway/{result-guard,result-guard-vitest,eslint-plugin-result-guard}
- **CI workflows:** Merged in `.github/workflows/` (affb24e); docs finalized (be7d624)

### Test Coverage Matrix — 79 tests

| Suite | Files | Count | Runner |
| --- | --- | --- | --- |
| Core (incl. 6 type-only) | guard.test.ts, guard.test-d.ts, decorator.test.ts, guard.edge.test.ts, decorator.edge.test.ts | 27 | Vitest |
| ESLint plugin | no-unhandled-result.test.ts, no-unchecked-result-access.test.ts | 14 | Vitest |
| Matchers | matchers.test.ts, matchers.edge.test.ts | 19 | Vitest |
| Matchers (same files) | matchers.test.ts, matchers.edge.test.ts | 19 | Jest |
| **Total** | | **79** | Vitest 60 + Jest 19 |
