import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { RuleTester } from "@typescript-eslint/rule-tester";
import { noUncheckedResultAccess } from "../src/rules/no-unchecked-result-access";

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

// The intended detection (documented here so the requirement is testable once
// the rule is implemented): a Result captured in a variable and then accessed
// via `.value`/`.error` before being checked should be flagged.
//
//     import { ok } from "neverthrow";
//     declare function doWork(): Result<string, Error>;
//     const r = doWork();
//     return r.value;   // <-- unsafe: r may be an Err
//
// Per the spec, the scaffold must fail loudly when invoked rather than run a
// real check. So we assert exactly that: enabling the rule throws a clear
// "Not implemented yet" error.

ruleTester.run("no-unchecked-result-access", noUncheckedResultAccess, {
  valid: [],
  invalid: [
    {
      // The scaffold must fail loudly when the rule is invoked.
      code: `import { ok } from "neverthrow"; declare function doWork(): Result<string, Error>; const r = doWork(); return r.value;`,
      filename: path.join(fixturesRoot, "file.ts"),
      errors: [{ messageId: "notImplemented" }],
    },
  ],
});
