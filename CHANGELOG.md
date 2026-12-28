# Changelog

## v0.2.0 – 2026-12-28

  - feat(eslint): `no-unchecked-result-access` now works. It flags `.value`, `.error`, `_unsafeUnwrap()` and `_unsafeUnwrapErr()` before the Result is checked. In 0.1.x it reported "not implemented" on every file
  - fix(codemod): only convert named functions with a `throw` that escapes them. Callbacks and functions that never throw were rewritten too
  - fix(codemod): await returned promises in async functions, keep existing `try/catch` blocks working, and return a Result from every path
  - docs: correct the package names in the install instructions, and add a comparison with neverthrow, zod and Effect

## Unreleased – 2026-08-06

  - docs(docs): 🏷️ add npm/license/node/pnpm badges to README 📋 add 14 topics section for discoverability ✅ add F1-F7 audit completion log to STATUS 🧪 document CI workflows ready for merge 🚀 note v0.1.1 release milestone 📝 update STATUS with Jest config leak fix
  - ci(ci): 🧪 add CI workflow with typecheck, lint, vitest, jest, build, changelog, verify, and codemod jobs 🔒 add release workflow with verify gate and npm publish 🏗️ matrix test across Node 20+22 and Ubuntu+Windows 📝 changelog idempotency check ✅ published artifacts verification

## v0.1.1 – 2026-08-05

  - feat(repo): rename packages to the @chejholloway/* npm scope and fix repo URLs
  - feat(guard): make guard spec-literal — no flattening of an already-`Result` value; a thrown `Result` passes through verbatim
  - test(core): add type-only thenable + double-guard type tests and rework edge tests
  - feat(codemod): add throw-based → `Result` codemod with snapshot/behavior test
  - feat(vitest): add Jest support running the same 19 matcher tests via shared adapters
  - feat(eslint): scaffold `no-unchecked-result-access` flow rule (not-implemented report)
  - test(core): add generator non-goal lock-in test and changelog automation script
  - docs: add CHANGELOG.md generated from `git log` since last tag
  - chore: add lint:self scripts, codemod/changelog root scripts, and eslint-plugin rule registration
  - fix(audit): edge-case audit — real gaps fixed, behavior locked with tests
  - chore(init): initial commit

**Packages:** @chejholloway/result-guard@0.1.1, @chejholloway/result-guard-vitest@0.1.1, @chejholloway/eslint-plugin-result-guard@0.1.1 (all MIT).

## Semantic versioning

`@chejholloway/result-guard` follows [Semantic Versioning](https://semver.org/) on every published package:

- **Major** — breaking changes to the public API or the spec-literal guard contract (e.g. flattening behavior, matcher semantics, rule behavior).
- **Minor** — new, backward-compatible features (new matchers, new rules, new overloads).
- **Patch** — backward-compatible bug fixes and documentation that ships inside a package tarball.

`CHANGELOG.md` is generated from `git log` since the last tag via `pnpm run changelog`. CI runs it and fails if the changelog isn't updated for the release. Only the `## Unreleased` section is auto-generated; past-release sections are written by hand and preserved on re-generation.
