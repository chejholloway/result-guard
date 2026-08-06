# Contributing

Thanks for contributing to `result-guard`. Everything here is enforced by the repo's scripts and CI — if a step is optional it says so.

## Development setup

Requirements:

- **Node** >= 20 (CI tests 20 and 22)
- **pnpm** >= 9 (the workspace lockfile is pnpm-native; do not use npm/yarn)

```sh
pnpm install
pnpm run test       # all Vitest suites + typecheck (60 tests)
pnpm --filter @chejholloway/result-guard-vitest run test:jest   # the 19 matcher tests under Jest
pnpm run lint       # lint all packages (with `lint:self` self-review of the eslint plugin)
pnpm run build      # emit dist/ for all three packages
```

`pnpm install` runs `esbuild`'s postinstall; the workspace denies it via `allowBuilds` in `pnpm-workspace.yaml`, so use a pnpm version that honors that (>= 10.26). Everything else works on pnpm 9.

## Defensive development checklist

The bar for code review is: **a behavior is only "done" when a test locks it in.**

- [ ] **Test-first.** Write the failing test, watch it fail, then make it pass. Type-only behavior gets a `*.test-d.ts` assertion (`expectTypeOf`), runtime behavior gets a `*.test.ts`.
- [ ] **Spec-first.** `guard()` is spec-literal by design: it does **not** flatten an already-`Result` value, and a *thrown* `Result` passes through verbatim (`throw ok(1)` → `Ok(1)`). Do not "fix" this behavior — it is locked by `packages/core/test/guard.test-d.ts` and `guard.edge.test.ts`.
- [ ] **Dual-runner parity.** The vitest package's matcher tests run under Vitest **and** Jest from the same files. A matcher change must pass both. Never fork the two runners' expectations.
- [ ] **Don't drop a `Result`.** New examples and docs must not trigger `no-unhandled-result`. `void doWork()` and `const r = doWork()` are fine; a bare `doWork();` is not.
- [ ] **Non-goals stay non-goals.** Generators/async-generators are intentionally not guarded (see README "Scope & Limitations"). `no-unchecked-result-access` is a phase-2 scaffold that reports "not implemented" — don't pretend it works.
- [ ] **Self-lint the plugin.** If you change `packages/eslint-plugin`, run `pnpm --filter @chejholloway/eslint-plugin-result-guard run lint:self` so the plugin's own rules pass on its source.

## Branch strategy

- Create a feature branch off `main`: `git checkout -b feat/my-thing`.
- Open a PR against `main`. CI (`.github/workflows/ci.yml`) gates on Node 20 + 22 across typecheck, lint, Vitest, Jest, build, changelog idempotency, published-artifact verification, and a Windows codemod smoke test — the PR must be green.
- Keep PRs small and reviewable; one logical change per PR.
- Do not force-push to `main`.

## Commit message format

[Conventional Commits](https://www.conventionalcommits.org/), `type(scope): subject`, one type per commit:

- `feat(guard): ...`, `fix(core): ...`, `test(vitest): ...`, `docs: ...`, `chore: ...`, `ci: ...`, `refactor: ...`, `build: ...`
- Scope is the package or area when it matters (`guard`, `core`, `vitest`, `eslint-plugin`, `codemod`, `changelog`, `ci`, `repo`).
- The repo's convention includes an emoji tag in the subject (e.g. `fix(guard): 🔁 make guard spec-literal`). Match the surrounding history.
- The subject line is the whole entry in the generated changelog — make it self-explanatory.

## Testing requirements

All 79 tests must pass before a PR is mergeable:

- 27 core (including 6 type-only) — Vitest
- 14 ESLint plugin — Vitest
- 19 matchers — Vitest
- 19 matchers (same files) — Jest

`pnpm run test` covers the Vitest 60 + typecheck; `pnpm --filter @chejholloway/result-guard-vitest run test:jest` covers the remaining 19. CI runs both.

**Changelog:** after your change, run `pnpm run changelog` and commit the updated `CHANGELOG.md`. CI regenerates the `## Unreleased` section and fails if it isn't idempotent. The `## Unreleased` section is auto-generated — do not hand-edit it; write past-release sections only.

## Publishing process

Releases are cut from `main` by a maintainer. The `release.yml` workflow verifies the gate and publishes when a tag is pushed.

1. Ensure the checklist is green: `pnpm run test`, `pnpm --filter @chejholloway/result-guard-vitest run test:jest`, `pnpm run build`, `pnpm run lint`.
2. Bump versions (all three packages move together): `pnpm -r exec npm version <patch|minor|major> --git-tag-version false`.
3. Update `CHANGELOG.md` if needed (`pnpm run changelog`), commit, tag: `git tag vX.Y.Z`.
4. Push: `git push origin main && git push origin vX.Y.Z`.
5. `release.yml` runs the full verify gate (typecheck, lint, Vitest, Jest, build, and `scripts/verify-published-artifacts.js` — which packs each package, installs from the tarball in a clean dir, and smoke-tests `dist/`) before `pnpm -r publish --access public`.

Version policy is in `CHANGELOG.md` ("Semantic versioning"): breaking changes are a major, backward-compatible features a minor, fixes a patch. `@ResultGuard()`'s default error shape must track `guard()`'s, or the declared type and runtime shape drift apart — that's a breaking change.
