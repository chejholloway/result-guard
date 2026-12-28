import { ESLintUtils } from "@typescript-eslint/utils";
import type { TSESTree } from "@typescript-eslint/utils";
import type * as ts from "typescript";

type Variant = "Ok" | "Err";

/** Which variant each member is safe on. On the other one it is `undefined` or throws. */
const SAFE_ON = new Map<string, Variant>([
  ["value", "Ok"],
  ["error", "Err"],
  ["_unsafeUnwrap", "Ok"],
  ["_unsafeUnwrapErr", "Err"],
]);

/**
 * Flags reading a Result's value or error where it has not been checked.
 *
 * There is no flow analysis here because TypeScript already does it: `isOk()`
 * and `isErr()` are type guards, so the type of `r` at a given line says which
 * variants are still possible there. The rule asks for that type.
 *
 * TypeScript itself rejects a plain unchecked `r.value`. It accepts
 * `r._unsafeUnwrap()` and anything behind a cast, which is where this rule
 * earns its keep.
 */
export const noUncheckedResultAccess = ESLintUtils.RuleCreator.withoutDocs({
  name: "no-unchecked-result-access",
  meta: {
    type: "problem",
    docs: {
      description: "Disallow reading a Result's value or error before checking which one it holds",
    },
    schema: [],
    messages: {
      unchecked:
        "`{{member}}` is only safe on {{safeOn}}, but this Result {{state}}. " +
        "Check it with .isOk() or .isErr() first, or use .match() or .unwrapOr().",
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    function variantOf(type: ts.Type): Variant | undefined {
      const name = type.getSymbol()?.getName();
      if (name !== "Ok" && name !== "Err") return undefined;
      // Other libraries have an `Ok` too, so also require neverthrow's guards.
      return type.getProperty("isOk") && type.getProperty("isErr") ? name : undefined;
    }

    /** The variants a node can still hold at this point; empty when it is not a Result. */
    function possibleVariants(node: TSESTree.Node): Set<Variant> {
      const type = services.getTypeAtLocation(node);
      const resolved = checker.getBaseConstraintOfType(type) ?? type;
      const members = resolved.isUnion() ? resolved.types : [resolved];
      return new Set(members.map(variantOf).filter((variant) => variant !== undefined));
    }

    // `(r as Ok<T, E>).value` and `(r as any).value` claim a check that never
    // happened, so look at the type of `r` itself.
    function withoutAssertions(node: TSESTree.Node): TSESTree.Node {
      while (
        node.type === "TSAsExpression" ||
        node.type === "TSTypeAssertion" ||
        node.type === "TSNonNullExpression" ||
        node.type === "TSSatisfiesExpression"
      ) {
        node = node.expression;
      }
      return node;
    }

    function check(source: TSESTree.Node, member: string | undefined, reportNode: TSESTree.Node) {
      const safeOn = member === undefined ? undefined : SAFE_ON.get(member);
      if (!member || !safeOn) return;

      const variants = possibleVariants(withoutAssertions(source));
      if (variants.size === 0 || (variants.size === 1 && variants.has(safeOn))) return;

      context.report({
        node: reportNode,
        messageId: "unchecked",
        data: {
          member,
          safeOn,
          state: variants.size === 1 ? `is ${[...variants][0]} here` : "has not been checked",
        },
      });
    }

    function propertyName(key: TSESTree.Node, computed: boolean): string | undefined {
      if (!computed && key.type === "Identifier") return key.name;
      return key.type === "Literal" && typeof key.value === "string" ? key.value : undefined;
    }

    return {
      MemberExpression(node) {
        check(node.object, propertyName(node.property, node.computed), node.property);
      },
      VariableDeclarator(node) {
        if (node.id.type !== "ObjectPattern" || !node.init) return;
        for (const property of node.id.properties) {
          if (property.type !== "Property") continue;
          check(node.init, propertyName(property.key, property.computed), property.key);
        }
      },
    };
  },
});
