import { ESLintUtils } from "@typescript-eslint/utils";
import type { TSESTree } from "@typescript-eslint/utils";

const createRule = ESLintUtils.RuleCreator(
  (name) =>
    `https://github.com/yourname/result-guard/blob/main/packages/eslint-plugin/docs/rules/${name}.md`
);

// "Result"/"ResultAsync" cover values typed through the union alias
// (e.g. a function declared to return `Result<T, E>`). "Ok"/"Err" cover
// the concrete constructor return types -- `ok("done")` infers as
// `Ok<string, never>`, not `Result<string, never>`, since there's no
// annotation forcing it to widen to the alias. Both need catching, or
// the rule misses the most literal version of the mistake it exists for.
// Trade-off: this is a name-based heuristic, not an import-verified one,
// so a user's own unrelated `Ok`/`Err`-named type would also match. That
// risk is accepted for v1; see no-unhandled-result.md for the caveat.
const RESULT_TYPE_NAMES = new Set(["Result", "ResultAsync", "Ok", "Err"]);

export const noUnhandledResult = createRule({
  name: "no-unhandled-result",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow calling a function that returns a Result or ResultAsync without checking, chaining, or explicitly discarding it",
    },
    schema: [],
    messages: {
      unhandled:
        "This expression evaluates to a {{typeName}} that is never checked. " +
        "Handle the Ok/Err case (e.g. with .match(), .isOk(), or await it and " +
        "check it), or discard it explicitly with `void`.",
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    function resultTypeName(node: TSESTree.Node): string | undefined {
      const tsNode = services.esTreeNodeToTSNodeMap.get(node);
      const type = checker.getTypeAtLocation(tsNode);

      // Covers both a plain class/interface symbol (Result) and a type
      // alias to one (some codebases re-export Result under their own
      // alias, in which case aliasSymbol is what carries the name).
      const name = type.getSymbol()?.getName() ?? type.aliasSymbol?.getName();
      return name && RESULT_TYPE_NAMES.has(name) ? name : undefined;
    }

    return {
      ExpressionStatement(node: TSESTree.ExpressionStatement) {
        const expr = node.expression;

        // `void doWork();` is an explicit, intentional discard.
        if (expr.type === "UnaryExpression" && expr.operator === "void") {
          return;
        }

        // Only bare calls and bare awaited calls are in scope for this
        // rule. Anything already being chained off of
        // (`doWork().andThen(...)`, `doWork().unwrapOr(...)`) is, by
        // definition, being handled, and won't reach here as a bare
        // ExpressionStatement in the first place -- the outer expression
        // in those cases is the chained call, not the raw Result.
        if (expr.type !== "CallExpression" && expr.type !== "AwaitExpression") {
          return;
        }

        const typeName = resultTypeName(expr);
        if (typeName) {
          context.report({ node, messageId: "unhandled", data: { typeName } });
        }
      },
    };
  },
});
