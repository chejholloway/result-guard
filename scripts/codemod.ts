import * as ts from "typescript";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

/**
 * Codemod: migrate throw-based functions into ones that return a
 * neverthrow `Result` instead of throwing.
 *
 * Which functions: function declarations, and functions assigned to a
 * variable, that contain a `throw` nothing inside them catches. Everything
 * else is left alone: functions that don't throw, inline callbacks (their
 * caller expects the original return value), class methods and generators.
 *
 * What changes in them:
 *   1. `throw <expr>;`  ->  `return err(<expr>);`
 *   2. `return <expr>;` ->  `return ok(<expr>);`, awaited in async functions
 *      so that a rejection becomes an Err
 *   3. `return ok(undefined);` is added if the end can be reached
 *   4. The body is wrapped in `try { ... } catch (e) { return err(e); }`
 *
 * The output is meant to be reviewed, not blindly shipped: import `ok` and
 * `err`, adjust the signatures by hand, and update the callers, which now
 * receive a Result.
 */

const ERR_FACTORY = "err";
const OK_FACTORY = "ok";

type Convertible = ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction;

/** Nested functions and classes have their own `return` and `throw`. */
const startsNewScope = (node: ts.Node): boolean => ts.isFunctionLike(node) || ts.isClassLike(node);

/** Whether a `throw` in this function can leave it. */
function throwsOut(node: ts.Node): boolean {
  if (startsNewScope(node)) return false;
  if (ts.isThrowStatement(node)) return true;
  if (ts.isTryStatement(node) && node.catchClause) {
    return throwsOut(node.catchClause) || (node.finallyBlock !== undefined && throwsOut(node.finallyBlock));
  }
  return ts.forEachChild(node, throwsOut) ?? false;
}

function isConvertible(node: ts.Node): node is Convertible {
  const named =
    ts.isFunctionDeclaration(node) ||
    ((ts.isFunctionExpression(node) || ts.isArrowFunction(node)) &&
      ts.isVariableDeclaration(node.parent) &&
      node.parent.initializer === node);
  if (!named || !node.body || !ts.isBlock(node.body)) return false;
  return !(node as Convertible).asteriskToken && throwsOut(node.body);
}

/** Whether control can never run past this statement. */
function alwaysExits(statement: ts.Statement | undefined): boolean {
  if (!statement) return false;
  if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) return true;
  if (ts.isBlock(statement)) return alwaysExits(statement.statements.at(-1));
  if (ts.isIfStatement(statement)) {
    return alwaysExits(statement.thenStatement) && alwaysExits(statement.elseStatement);
  }
  if (ts.isTryStatement(statement)) {
    return (
      alwaysExits(statement.finallyBlock) ||
      (alwaysExits(statement.tryBlock) &&
        (!statement.catchClause || alwaysExits(statement.catchClause.block)))
    );
  }
  return false;
}

/** Expressions that cannot be a promise, where `await` would only be noise. */
const isPlainValue = (node: ts.Expression): boolean =>
  ts.isAwaitExpression(node) ||
  ts.isLiteralExpression(node) ||
  ts.isTemplateExpression(node) ||
  ts.isObjectLiteralExpression(node) ||
  ts.isArrayLiteralExpression(node) ||
  node.kind === ts.SyntaxKind.TrueKeyword ||
  node.kind === ts.SyntaxKind.FalseKeyword ||
  node.kind === ts.SyntaxKind.NullKeyword;

function convertBody(body: ts.Block, isAsync: boolean, context: ts.TransformationContext): ts.Block {
  const f = context.factory;
  const returnCall = (name: string, value: ts.Expression) =>
    f.createReturnStatement(f.createCallExpression(f.createIdentifier(name), undefined, [value]));

  const visitor =
    (locallyCaught: boolean) =>
    (node: ts.Node): ts.Node => {
      if (startsNewScope(node)) return node;
      if (ts.isTryStatement(node) && node.catchClause) {
        // The function handles these throws itself, so they must stay throws.
        return f.updateTryStatement(
          node,
          ts.visitEachChild(node.tryBlock, visitor(true), context),
          ts.visitEachChild(node.catchClause, visitor(locallyCaught), context),
          node.finallyBlock && ts.visitEachChild(node.finallyBlock, visitor(locallyCaught), context),
        );
      }
      if (ts.isThrowStatement(node)) {
        return locallyCaught ? node : returnCall(ERR_FACTORY, node.expression);
      }
      if (ts.isReturnStatement(node)) {
        if (!node.expression) return returnCall(OK_FACTORY, f.createIdentifier("undefined"));
        const needsAwait = isAsync && !isPlainValue(node.expression);
        return returnCall(
          OK_FACTORY,
          needsAwait ? f.createAwaitExpression(node.expression) : node.expression,
        );
      }
      return ts.visitEachChild(node, visitor(locallyCaught), context);
    };

  const statements = [...ts.visitEachChild(body, visitor(false), context).statements];
  if (!alwaysExits(body)) statements.push(returnCall(OK_FACTORY, f.createIdentifier("undefined")));

  const catchClause = f.createCatchClause(
    f.createVariableDeclaration("e"),
    f.createBlock([returnCall(ERR_FACTORY, f.createIdentifier("e"))], true),
  );
  return f.createBlock(
    [f.createTryStatement(f.createBlock(statements, true), catchClause, undefined)],
    true,
  );
}

export function transformSource(source: string, fileName = "module.ts"): string {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);

  const transformed = ts.transform(sf, [
    (context) => {
      const f = context.factory;
      const visit: ts.Visitor = (node) => {
        if (!isConvertible(node)) return ts.visitEachChild(node, visit, context);

        const isAsync = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ?? false;
        const body = convertBody(node.body as ts.Block, isAsync, context);
        if (ts.isFunctionDeclaration(node)) {
          return f.updateFunctionDeclaration(
            node,
            node.modifiers,
            node.asteriskToken,
            node.name,
            node.typeParameters,
            node.parameters,
            node.type,
            body,
          );
        }
        if (ts.isFunctionExpression(node)) {
          return f.updateFunctionExpression(
            node,
            node.modifiers,
            node.asteriskToken,
            node.name,
            node.typeParameters,
            node.parameters,
            node.type,
            body,
          );
        }
        return f.updateArrowFunction(
          node,
          node.modifiers,
          node.typeParameters,
          node.parameters,
          node.type,
          node.equalsGreaterThanToken,
          body,
        );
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
