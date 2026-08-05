import * as ts from "typescript";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

/**
 * Codemod: migrate a throw-based function into one that returns a
 * neverthrow `Result` instead of throwing.
 *
 * Strategy per function/arrow body:
 *   1. `throw <expr>;`  ->  `return err(<expr>);`
 *   2. `return <expr>;` ->  `return ok(<expr>);`   (early returns)
 *   3. The whole body is wrapped in `try { ... } catch (e) { return err(e); }`
 *      and the final expression statement `X;` becomes `return ok(X);`.
 *
 * This is intentionally conservative: it only touches function/arrow
 * bodies (not constructors, getters, or setters) and never renames or
 * removes anything. The output is meant to be reviewed, not blindly
 * shipped -- run it, then adjust signatures (`Result<T, unknown>`) by hand.
 */

const ERR_FACTORY = "err";
const OK_FACTORY = "ok";

function wrapInResultReturn(node: ts.Node, context: ts.TransformationContext): ts.Block {
  const factory = context.factory;
  // 1 + 2: rewrite throw / return inside the body (reversed so the
  // `return` transform doesn't accidentally match rewritten `throw`s).
  const visit = (n: ts.Node): ts.Node => {
    if (ts.isThrowStatement(n)) {
      return factory.createReturnStatement(
        factory.createCallExpression(factory.createIdentifier(ERR_FACTORY), undefined, [n.expression])
      );
    }
    if (ts.isReturnStatement(n)) {
      const expr = n.expression ?? factory.createIdentifier("undefined");
      return factory.createReturnStatement(
        factory.createCallExpression(factory.createIdentifier(OK_FACTORY), undefined, [expr])
      );
    }
    return ts.visitEachChild(n, visit, context);
  };

  const visited = ts.visitEachChild(node, visit, context) as typeof node;

  // 3: take the (possibly rewritten) body, turn a trailing expression
  // statement into `return ok(expr)`, then wrap everything in
  // `try { ... } catch (e) { return err(e); }`.
  const body = getBodyBlock(visited, factory);
  const statements = [...body.statements];

  const last = statements[statements.length - 1];
  if (last && ts.isExpressionStatement(last)) {
    statements[statements.length - 1] = factory.createReturnStatement(
      factory.createCallExpression(factory.createIdentifier(OK_FACTORY), undefined, [last.expression])
    );
  }

  const tryBlock = factory.createBlock(statements, true);
  const catchClause = factory.createCatchClause(
    factory.createVariableDeclaration(factory.createIdentifier("e"), undefined, undefined, undefined),
    factory.createBlock(
      [
        factory.createReturnStatement(
          factory.createCallExpression(factory.createIdentifier(ERR_FACTORY), undefined, [factory.createIdentifier("e")])
        ),
      ],
      true
    )
  );

  return factory.createBlock([factory.createTryStatement(tryBlock, catchClause, undefined)], true);
}

function getBodyBlock(node: ts.Node, factory: ts.NodeFactory): ts.Block {
  if (ts.isBlock(node)) return node;
  // Arrow with expression body: `() => foo` -> `{ return ok(foo); }`
  const expr = node as ts.Expression;
  return factory.createBlock(
    [factory.createReturnStatement(factory.createCallExpression(factory.createIdentifier(OK_FACTORY), undefined, [expr]))],
    true
  );
}

export function transformSource(source: string, fileName = "module.ts"): string {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const factory = ts.factory;

  const transformed = ts.transform(sf, [
    (context) => {
      const f = context.factory;
      const visit: ts.Visitor = (node) => {
        if (ts.isFunctionDeclaration(node) && node.body) {
          return f.updateFunctionDeclaration(
            node,
            node.modifiers,
            node.asteriskToken,
            node.name,
            node.typeParameters,
            node.parameters,
            node.type,
            wrapInResultReturn(node.body, context)
          );
        }
        if (ts.isArrowFunction(node) && node.body) {
          const wb = wrapInResultReturn(node.body, context);
          return f.updateArrowFunction(
            node,
            node.modifiers,
            node.typeParameters,
            node.parameters,
            node.type,
            node.equalsGreaterThanToken,
            wb
          );
        }
        return ts.visitEachChild(node, visit, context);
      };
      return (root) => ts.visitNode(root, visit) as ts.SourceFile;
    },
  ]);

  const printer = ts.createPrinter({ newLine: ts.NewLineKind.LineFeed });
  return printer.printFile(transformed.transformed[0]);
}

// --- CLI ---
// `import.meta.url` is a `file://` URL while `process.argv[1]` is an OS path.
// Comparing them verbatim only works when the runner happens to put a
// `file://` path in argv[1] (POSIX `tsx`); on Windows (`file:///C:/...` vs
// `C:\...`) the check never matched, so the CLI silently did nothing.
// Normalize both sides to absolute paths for a portable main-module check.
const isMain =
  process.argv[1] !== undefined &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.error("Usage: codemod <input.ts> [output.ts]");
    process.exit(1);
  }
  const input = resolve(args[0]);
  const output = args[1] ? resolve(args[1]) : input;
  const src = readFileSync(input, "utf8");
  const out = transformSource(src, relative(process.cwd(), input));
  mkdirSync(resolve(output, ".."), { recursive: true });
  writeFileSync(output, out, "utf8");
  console.log(`Transformed ${input} -> ${output}`);
}
