// ESLint 9 flat config for the whole repo.
//
// Covers the TypeScript sources in `scripts/` and every workspace package
// (`packages/core`, `packages/vitest`, `packages/eslint-plugin`). The
// per-package `lint:self` scripts run `eslint . --ext .ts,.tsx` from inside
// each package dir; this file is picked up via ESLint's config lookup and is
// the single source of truth for all of them.
//
// Rules are intentionally small: the point of the repo's lint setup is that
// it runs and is green, not that it debates style. Only universally-agreed
// core rules are enabled; no type-aware parsing is used so linting stays fast
// and independent of each package's tsconfig.
import tseslint from "@typescript-eslint/parser";

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "**/*.snap",
    ],
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    languageOptions: {
      parser: tseslint,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
      },
    },
    rules: {
      "no-var": "error",
      "prefer-const": "error",
    },
  },
];
