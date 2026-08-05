import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { RuleTester } from "@typescript-eslint/rule-tester";
import { noUnhandledResult } from "../src/rules/no-unhandled-result";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesRoot = path.join(__dirname, "fixtures");

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      projectService: true,
      tsconfigRootDir: fixturesRoot,
    },
  },
});

// Shared setup so every test case has `guard`, `ok`, `err` in scope
// without repeating the import in every single code sample below.
const setup = `
  import { ok, err, Result, ResultAsync } from "neverthrow";

  declare function doWork(id: string): Result<string, Error>;
  declare function doWorkAsync(id: string): ResultAsync<string, Error>;
  declare function plainFn(id: string): string;
  declare function plainAsyncFn(id: string): Promise<string>;
`;

ruleTester.run("no-unhandled-result", noUnhandledResult, {
  valid: [
    {
      // assigning the Result to a variable counts as handling it enough
      // for this rule -- it's no longer a bare, unreachable statement
      code: `${setup}\nconst result = doWork("1");`,
      filename: path.join(fixturesRoot, "file.ts"),
    },
    {
      // explicit discard
      code: `${setup}\nvoid doWork("1");`,
      filename: path.join(fixturesRoot, "file.ts"),
    },
    {
      // chained off of -- the outer expression is the chained call's
      // own type, not a bare Result sitting unhandled
      code: `${setup}\ndoWork("1").match(\n  (v) => console.log(v),\n  (e) => console.error(e)\n);`,
      filename: path.join(fixturesRoot, "file.ts"),
    },
    {
      // a plain function call with no Result involved at all
      code: `${setup}\nplainFn("1");`,
      filename: path.join(fixturesRoot, "file.ts"),
    },
    {
      // awaiting an ordinary Promise, unrelated to Result
      code: `${setup}\nasync function run() {\n  await plainAsyncFn("1");\n}`,
      filename: path.join(fixturesRoot, "file.ts"),
    },
    {
      // return statement -- not an ExpressionStatement, out of scope
      // for this rule (the caller is the one who now has the Result)
      code: `${setup}\nfunction wrapper() {\n  return doWork("1");\n}`,
      filename: path.join(fixturesRoot, "file.ts"),
    },
  ],
  invalid: [
    {
      code: `${setup}\ndoWork("1");`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "unhandled", data: { typeName: "Result" } }],
    },
    {
      code: `${setup}\ndoWorkAsync("1");`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "unhandled", data: { typeName: "ResultAsync" } }],
    },
    {
      code: `${setup}\nasync function run() {\n  await doWorkAsync("1");\n}`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "unhandled", data: { typeName: "Result" } }],
    },
    {
      // ok()/err() called directly and dropped -- same problem even
      // without a named function in between
      code: `${setup}\nok("done");`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "unhandled", data: { typeName: "Ok" } }],
    },
    {
      // A type assertion wrapping the dropped call (`as any` is exactly
      // what someone reaches for to silence a type error -- which is the
      // case this rule should still catch). The TSAsExpression must be
      // unwrapped to the inner CallExpression.
      code: `${setup}\ndoWork("1") as any;`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "unhandled", data: { typeName: "Result" } }],
    },
    {
      // Optional call expression: `doWork?.("1")`. Must be treated the
      // same as a plain call. Optional chaining wraps the call in a
      // ChainExpression, so the rule peels it to the inner
      // OptionalCallExpression before checking.
      code: `${setup}\ndoWork?.("1");`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "unhandled", data: { typeName: "Result" } }],
    },
    {
      // Sequence expression: a Result dropped as one element of a comma
      // sequence is still an unhandled Result.
      code: `${setup}\ndoWork("1"), plainFn("1");`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "unhandled", data: { typeName: "Result" } }],
    },
  ],
});
