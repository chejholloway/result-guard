import { ESLintUtils } from "@typescript-eslint/utils";

/**
 * Phase-2 flow-analysis rule (SCAFFOLD ONLY).
 *
 * Why this exists as a placeholder: the existing `no-unhandled-result` rule
 * only catches a `Result` dropped as a bare statement. It does NOT catch the
 * sneakier case where a `Result` is captured in a variable and then accessed
 * unsafely before being checked, e.g.
 *
 *     const r = doWork();
 *     return r.value;   // r might be an Err -- .value is unsafe here
 *
 * Detecting that requires real control-flow analysis: tracking whether a
 * `Result`-typed binding has been narrowed to Ok/Err along every path before
 * a `.value` / `.error` access. That is a non-trivial dataflow pass and is
 * intentionally out of scope for v1.
 *
 * Until it is implemented, the rule reports itself as not implemented so that
 * any attempt to enable it in a config fails loudly instead of silently doing
 * nothing. See README "Future work" for the intended behavior and the test
 * `no-unchecked-result-access.test.ts` for the detection it should one day do.
 */
export const noUncheckedResultAccess = ESLintUtils.RuleCreator(
  (name) =>
    `https://github.com/chejholloway/result-guard/blob/main/packages/eslint-plugin/docs/rules/${name}.md`
)({
  name: "no-unchecked-result-access",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow unsafe access to a Result's value/error before it has been checked (phase-2 flow analysis; not yet implemented)",
    },
    schema: [],
    messages: {
      notImplemented:
        "eslint-plugin-result-guard/no-unchecked-result-access is not implemented yet. " +
        "It requires control-flow analysis to detect unsafe `.value`/`.error` access on a " +
        "Result binding before it has been checked. See README 'Future work'.",
    },
  },
  defaultOptions: [],
  create(context) {
    // Scaffold: refuse to silently do nothing. Emit a clear "not implemented"
    // report on every file so enabling the rule fails loudly in CI/review
    // instead of passing vacuously. The real dataflow check belongs in phase 2.
    return {
      Program() {
        context.report({ loc: { line: 1, column: 0 }, messageId: "notImplemented" });
      },
    };
  },
});
