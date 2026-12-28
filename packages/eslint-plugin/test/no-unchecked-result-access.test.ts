import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { RuleTester } from "@typescript-eslint/rule-tester";
import { noUncheckedResultAccess } from "../src/rules/no-unchecked-result-access";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesRoot = path.join(__dirname, "fixtures");
const filename = path.join(fixturesRoot, "file.ts");

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      projectService: true,
      tsconfigRootDir: fixturesRoot,
    },
  },
});

const setup = `
  import { ok, err, Ok, Err, Result, ResultAsync } from "neverthrow";

  declare function doWork(): Result<string, Error>;
  declare function doWorkAsync(): ResultAsync<string, Error>;
  declare function use(value: unknown): void;
`;

const WRONG_BRANCH = "wrong branch";
const valid = (name: string, code: string) => ({ name, code: `${setup}\n${code}`, filename });
const invalid = (name: string, code: string, ...members: string[]) => ({
  name,
  code: `${setup}\n${code}`,
  filename,
  errors: members.map((member) => ({
    messageId: "unchecked" as const,
    data: {
      member,
      safeOn: member === "value" || member === "_unsafeUnwrap" ? "Ok" : "Err",
      state: name === WRONG_BRANCH ? "is Err here" : "has not been checked",
    },
  })),
});

ruleTester.run("no-unchecked-result-access", noUncheckedResultAccess, {
  valid: [
    valid("inside isOk()", `const r = doWork(); if (r.isOk()) use(r.value); else use(r.error);`),
    valid("after returning on isErr()", `function f() { const r = doWork(); if (r.isErr()) return r.error; return r.value; }`),
    valid("after throwing on isErr()", `function f() { const r = doWork(); if (r.isErr()) throw r.error; return r._unsafeUnwrap(); }`),
    valid("in a ternary", `const r = doWork(); use(r.isOk() ? r.value : r.error);`),
    valid("after &&", `const r = doWork(); use(r.isOk() && r.value);`),
    valid("check stored in a const", `const r = doWork(); const good = r.isOk(); if (good) use(r.value);`),
    valid("instanceof check", `const r = doWork(); if (r instanceof Ok) use(r.value);`),
    valid("unwrap after a check", `const r = doWork(); if (r.isOk()) use(r._unsafeUnwrap()); else use(r._unsafeUnwrapErr());`),
    valid("destructuring after a check", `const r = doWork(); if (r.isOk()) { const { value } = r; use(value); }`),
    valid("known Ok and Err", `use(ok(1).value); use(err("x").error); use(ok(1)._unsafeUnwrap());`),
    valid("awaited and checked", `async function f() { const r = await doWorkAsync(); if (r.isOk()) use(r.value); }`),
    valid("property on an object, checked", `const o = { r: doWork() } as const; if (o.r.isOk()) use(o.r.value);`),
    valid("safe methods", `const r = doWork(); use(r.unwrapOr("x")); r.match(use, use); r.map(use);`),
    valid("unrelated type with value and error", `declare const field: { value: string; error: Error }; use(field.value); use(field.error);`),
    valid("unrelated type that is named Ok", `namespace Other { export class Ok { value = 1; } } declare const o: Other.Ok; use(o.value);`),
    valid("any is not known to be a Result", `declare const a: any; use(a.value); use(a._unsafeUnwrap());`),
    valid("computed name that is not a literal", `const r = doWork(); declare const key: "isOk"; use(r[key]);`),
  ],
  invalid: [
    invalid("value before a check", `const r = doWork(); use(r.value);`, "value"),
    invalid("error before a check", `const r = doWork(); use(r.error);`, "error"),
    invalid("unwrap before a check", `const r = doWork(); use(r._unsafeUnwrap());`, "_unsafeUnwrap"),
    invalid("unwrapErr before a check", `const r = doWork(); use(r._unsafeUnwrapErr());`, "_unsafeUnwrapErr"),
    invalid("directly on the call", `use(doWork()._unsafeUnwrap());`, "_unsafeUnwrap"),
    invalid("on an awaited ResultAsync", `async function f() { use((await doWorkAsync())._unsafeUnwrap()); }`, "_unsafeUnwrap"),
    invalid(WRONG_BRANCH, `const r = doWork(); if (r.isErr()) use(r._unsafeUnwrap());`, "_unsafeUnwrap"),
    invalid("after the checked block ends", `const r = doWork(); if (r.isOk()) use(r.value); use(r._unsafeUnwrap());`, "_unsafeUnwrap"),
    invalid("check that does not exit", `const r = doWork(); if (r.isErr()) use("logged"); use(r._unsafeUnwrap());`, "_unsafeUnwrap"),
    invalid("reassigned after a check", `let r = doWork(); if (r.isOk()) { r = doWork(); use(r._unsafeUnwrap()); }`, "_unsafeUnwrap"),
    invalid("cast to Ok", `const r = doWork(); use((r as Ok<string, Error>).value);`, "value"),
    invalid("cast to any", `const r = doWork(); use((r as any).value);`, "value"),
    invalid("non-null assertion", `const r = doWork(); use(r!._unsafeUnwrap());`, "_unsafeUnwrap"),
    invalid("optional access", `declare const r: Result<string, Error> | undefined; use(r?._unsafeUnwrap());`, "_unsafeUnwrap"),
    invalid("quoted property", `const r = doWork(); use(r["_unsafeUnwrap"]());`, "_unsafeUnwrap"),
    invalid("destructuring", `const r = doWork(); const { value, error: e } = r as any; use([value, e]);`, "value", "error"),
    invalid("generic Result", `function f<R extends Result<string, Error>>(r: R) { use(r._unsafeUnwrap()); }`, "_unsafeUnwrap"),
  ],
});
