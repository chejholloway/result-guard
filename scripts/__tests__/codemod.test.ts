import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";
import { transformSource } from "../codemod";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = readFileSync(resolve(here, "../__fixtures__/throw-based.ts"), "utf8");

/**
 * The codemod emits `ok(...)` / `err(...)` calls. To make the transformed
 * module loadable and verify its behavior (the spec's "passes the existing
 * guard tests" proxy), we inline minimal `ok`/`err` factories with the same
 * shape neverthrow exposes (the test only inspects `.isOk()` / `.value` /
 * `.error`). A real migration would import these from "neverthrow".
 */
function makeLoadable(source: string): string {
  return [
    `const ok = (v) => ({ isOk: () => true, isErr: () => false, value: v, error: undefined });`,
    `const err = (e) => ({ isOk: () => false, isErr: () => true, value: undefined, error: e });`,
    source,
  ].join("\n");
}

describe("codemod", () => {
  const out = transformSource(fixture, "throw-based.ts");

  it("produces stable, reviewed output (snapshot)", () => {
    // Snapshot guards against silent regressions in the transform.
    expect(out).toMatchSnapshot();
  });

  it("emits Result-returning code that compiles (transpiles without syntax errors)", () => {
    const loadable = makeLoadable(out);
    const result = ts.transpileModule(loadable, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      reportDiagnostics: true,
    });
    const syntaxErrors = (result.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
    expect(syntaxErrors).toHaveLength(0);
  });

  it("the transformed module behaves as Result-returning functions (Ok on success, Err on throw)", async () => {
    const loadable = makeLoadable(out);
    const transpiled = ts.transpileModule(loadable, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const tmp = resolve(tmpdir(), "throw-based.transformed.mjs");
    writeFileSync(tmp, transpiled);
    try {
      const mod = (await import("file:///" + tmp.replace(/\\/g, "/"))) as {
        parseJson: (s: string) => { isOk: () => boolean; value?: unknown; error?: unknown };
        fetchUser: (s: string) => { isOk: () => boolean; value?: unknown; error?: unknown };
      };
      const good = mod.parseJson('{"id":7}');
      expect(good.isOk()).toBe(true);
      expect((good as { value: { id: number } }).value).toEqual({ id: 7 });

      const bad = mod.parseJson('{"id":"x"}');
      expect(bad.isOk()).toBe(false);

      const missing = mod.fetchUser("");
      expect(missing.isOk()).toBe(false);

      const present = mod.fetchUser("42");
      expect(present.isOk()).toBe(true);
    } finally {
      unlinkSync(tmp);
    }
  });
});
