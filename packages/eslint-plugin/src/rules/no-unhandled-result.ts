import { ESLintUtils } from "@typescript-eslint/utils";
import type { TSESTree } from "@typescript-eslint/utils";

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

// Rules are built without a docs URL: the per-rule markdown under
// packages/eslint-plugin/docs/rules/<name>.md does not exist yet, so pointing
// `meta.docs.url` at it would 404. The README documents both rules until the
// docs are actually written.
export const noUnhandledResult = ESLintUtils.RuleCreator.withoutDocs({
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

      // A function declared `Result<T, E>` (or `ResultAsync<T, E>`) shows
      // up through its type alias, which is the most precise name to
      // report. Prefer it -- `Result` is modeled under the hood as the
      // union `Ok<T, E> | Err<T, E>`, so without this preference the rule
      // would report the inner "Ok"/"Err" shape instead.
      const topName = type.aliasSymbol?.getName() ?? type.getSymbol()?.getName();
      if (topName && RESULT_TYPE_NAMES.has(topName)) return topName;

      // Optional chaining (`doWork?.()`) widens the call's type to
      // `Result<...> | undefined`, which drops the alias. Search the union
      // constituents (recursively -- Result is itself an Ok|Err union) for
      // any known Result name.
      return findResultNameInUnion(type);
    }

    function findResultNameInUnion(type: unknown): string | undefined {
      const t = type as { isUnion?: () => boolean; types?: unknown[] };
      if (!t.isUnion?.()) return undefined;
      for (const member of t.types ?? []) {
        const m = member as {
          aliasSymbol?: { getName: () => string };
          getSymbol?: () => { getName: () => string } | undefined;
        };
        const name = m.aliasSymbol?.getName() ?? m.getSymbol?.()?.getName();
        if (name && RESULT_TYPE_NAMES.has(name)) return name;
      }
      for (const member of t.types ?? []) {
        const nested = findResultNameInUnion(member);
        if (nested) return nested;
      }
      return undefined;
    }

    // Peel TS type assertions (`x as any`) and non-null assertions (`x!`)
    // so a dropped call hidden behind one of those is still checked. `as any`
    // is exactly what someone reaches for to silence the type error a dropped
    // Result produces, so the rule must look through it rather than stopping
    // at the assertion node. Note: `@typescript-eslint` drops parentheses at
    // parse time, so there is no `ParenthesizedExpression` node to unwrap.
    function unwrap(node: TSESTree.Node): TSESTree.Node {
      while (
        node.type === "TSAsExpression" ||
        node.type === "TSNonNullExpression" ||
        // Optional chaining (`doWork?.()`) is wrapped in a ChainExpression
        // around the underlying optional call -- peel it so the dropped call
        // inside is still checked. (The inner call is a plain CallExpression
        // with `optional: true`; there is no separate OptionalCallExpression
        // node type in @typescript-eslint v8.)
        node.type === "ChainExpression"
      ) {
        node = (node as { expression: TSESTree.Node }).expression;
      }
      return node;
    }

    // Returns the inner expression node to report, or undefined if the
    // expression is not an unhandled Result. An explicit `void` discard is
    // always allowed.
    function unhandledResultNode(node: TSESTree.Node): TSESTree.Node | undefined {
      const inner = unwrap(node);
      if (inner.type === "UnaryExpression" && inner.operator === "void") {
        return undefined;
      }
      const isResultCall =
        inner.type === "CallExpression" || inner.type === "AwaitExpression";
      if (!isResultCall) return undefined;
      return resultTypeName(inner) ? inner : undefined;
    }

    function report(node: TSESTree.Node) {
      const typeName = resultTypeName(node)!;
      context.report({ node, messageId: "unhandled", data: { typeName } });
    }

    return {
      ExpressionStatement(node: TSESTree.ExpressionStatement) {
        // A comma sequence: every element is its own statement, so each
        // must be checked independently -- a Result dropped anywhere in the
        // sequence is still an unhandled Result.
        if (node.expression.type === "SequenceExpression") {
          for (const el of node.expression.expressions) {
            const reportNode = unhandledResultNode(el);
            if (reportNode) report(reportNode);
          }
          return;
        }

        const reportNode = unhandledResultNode(node.expression);
        if (reportNode) report(reportNode);
      },
    };
  },
});
