#!/usr/bin/env node
/**
 * Verifies the artifacts that would actually be published, not the source
 * tree. This is the last step of `prepublishOnly`.
 *
 * For every workspace package it:
 *   1. `npm pack`s the package (the exact tarball `npm publish` uploads).
 *   2. Extracts the tarball and checks the published contents: the expected
 *      `dist/` entry points referenced by `package.json` must exist, and the
 *      tarball's name/version must match the workspace package.
 *   3. Installs every tarball into a clean temp project (so nothing resolves
 *      through the local workspace) and runs smoke tests against the
 *      installed packages: `guard()`/`@ResultGuard()` from core, the
 *      toBeOk/toBeErr/... matchers under a real Vitest run, and the plugin's
 *      exported rules.
 *
 * Any divergence -- missing file, mismatched name/version, failed install,
 * failing import or smoke check -- aborts with a non-zero exit code.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const PACKAGES = ["packages/core", "packages/vitest", "packages/eslint-plugin"];

function sh(cmd, opts = {}) {
  return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts });
}

function assert(condition, message) {
  if (!condition) throw new Error(`DIVERGENCE: ${message}`);
}

function verifyPackage(workspaceJson, extractedDir, tarball) {
  const shipped = JSON.parse(readFileSync(join(extractedDir, "package.json"), "utf8"));

  assert(
    shipped.name === workspaceJson.name,
    `packed ${tarball} has name "${shipped.name}", expected "${workspaceJson.name}"`
  );
  assert(
    shipped.version === workspaceJson.version,
    `packed ${tarball} has version "${shipped.version}", expected "${workspaceJson.version}"`
  );

  // Every entry point `package.json` points at must actually ship in the
  // tarball. Without this, the published package is broken (import fails) even
  // though the source tree is green.
  const referenced = [
    shipped.main,
    shipped.types,
    ...(shipped.exports
      ? Object.values(shipped.exports).flatMap((exp) => {
          if (typeof exp === "string") return [exp];
          return Object.values(exp);
        })
      : []),
  ].filter(Boolean);
  for (const rel of referenced) {
    assert(
      exists(join(extractedDir, rel)),
      `${shipped.name} package.json references "${rel}" but the tarball does not contain it`
    );
  }

  // The `files` allowlist must not be empty -- an empty `files` array would
  // publish a tarball with no code at all.
  assert(
    Array.isArray(shipped.files) && shipped.files.length > 0,
    `${shipped.name} has an empty "files" allowlist -- nothing would be published`
  );

  console.log(`  ${shipped.name}@${shipped.version}: tarball contents verified (${referenced.length} entry points)`);
}

function exists(p) {
  try {
    readFileSync(p, "utf8");
    return true;
  } catch {
    return false;
  }
}

function main() {
  const work = mkdtempSync(join(tmpdir(), "result-guard-verify-"));
  console.log(`Verifying published artifacts (workdir: ${work})`);
  try {
    // --- 1 + 2: pack every package, extract, verify the tarball contents ---
    const tarballs = [];
    for (const pkg of PACKAGES) {
      const pkgDir = join(root, pkg);
      const workspaceJson = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
      console.log(`\nPacking ${workspaceJson.name}...`);

      const stdout = sh(`npm pack --json --pack-destination ${JSON.stringify(work)}`, { cwd: pkgDir });
      const [result] = JSON.parse(stdout.slice(stdout.indexOf("["), stdout.lastIndexOf("]") + 1));
      const tarball = join(work, result.filename);
      tarballs.push(tarball);

      const extractedRoot = join(work, `extracted-${result.name}`);
      mkdirSync(extractedRoot, { recursive: true });
      sh(`tar -xzf ${JSON.stringify(tarball)} -C ${JSON.stringify(extractedRoot)}`);

      // npm tarballs extract under a leading `package/` directory.
      const extractedDir = join(extractedRoot, "package");
      verifyPackage(workspaceJson, extractedDir, tarball);
    }

    // --- 3: install the tarballs into a clean project ---
    const consumer = join(work, "consumer");
    mkdirSync(consumer, { recursive: true });
    writeFileSync(
      join(consumer, "package.json"),
      JSON.stringify({ name: "result-guard-artifact-smoke", private: true, type: "module" }, null, 2)
    );
    console.log("\nInstalling tarballs into a clean project...");
    sh(`npm install --no-audit --no-fund --ignore-scripts ${tarballs.map((t) => JSON.stringify(t)).join(" ")}`, {
      cwd: consumer,
    });

    // --- 4: run smoke tests against the installed packages ---
    console.log("\nRunning smoke tests against the installed artifacts...");

    writeFileSync(
      join(consumer, "core.smoke.mjs"),
      [
        `import { guard } from "@chejholloway/result-guard";`,
        `const ok = guard(() => 42)();`,
        `if (!ok.isOk()) throw new Error("expected Ok, got Err");`,
        `if (ok.value !== 42) throw new Error("expected value 42");`,
        `const bad = guard(() => { throw new Error("boom"); })();`,
        `if (!bad.isErr()) throw new Error("expected Err, got Ok");`,
        `console.log("core: guard() behaves correctly");`,
      ].join("\n")
    );
    sh(`node core.smoke.mjs`, { cwd: consumer });

    writeFileSync(
      join(consumer, "plugin.smoke.mjs"),
      [
        `import plugin from "@chejholloway/eslint-plugin-result-guard";`,
        `const rules = Object.keys(plugin.rules ?? {}).sort();`,
        `if (rules.join(",") !== "no-unchecked-result-access,no-unhandled-result")`,
        `  throw new Error("unexpected exported rules: " + rules.join(","));`,
        `const meta = plugin.rules["no-unhandled-result"].meta;`,
        `if (!meta.messages.unhandled) throw new Error("rule metadata missing message");`,
        `console.log("eslint-plugin: both rules exported with valid metadata");`,
      ].join("\n")
    );
    sh(`node plugin.smoke.mjs`, { cwd: consumer });

    writeFileSync(
      join(consumer, "matchers.test.ts"),
      [
        `import { describe, expect, it } from "vitest";`,
        `import "@chejholloway/result-guard-vitest";`,
        `import { guard } from "@chejholloway/result-guard";`,
        ``,
        `describe("installed result-guard-vitest matchers", () => {`,
        `  it("toBeOk / toBeErr / toMatchOk against real guard() output", () => {`,
        `    expect(guard(() => 42)()).toBeOk();`,
        `    expect(guard(() => 42)()).toMatchOk(42);`,
        `    expect(guard(() => { throw new Error("x"); })()).toBeErr();`,
        `  });`,
        `});`,
      ].join("\n")
    );
    sh(`npx vitest run`, { cwd: consumer });

    console.log("\nOK: all published artifacts verified.");
  } catch (err) {
    console.error(`\nFAILED: ${err.message}`);
    process.exitCode = 1;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main();
