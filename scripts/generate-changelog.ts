import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Generates (or updates) CHANGELOG.md from `git log` since the last tag.
 *
 * Behavior:
 *   - Finds the most recent tag via `git describe --tags --abbrev=0`.
 *   - Collects commits after that tag with `git log <tag>..HEAD`.
 *   - If no tag exists, uses all commits.
 *   - Prepends a new "## Unreleased" section (dated today) listing the
 *     subject lines. If a section for today already exists, it is replaced
 *     so re-runs are idempotent.
 *
 * CI runs this and fails if CHANGELOG.md is not updated for the release.
 */

const root = resolve(import.meta.dirname, "..");
const changelogPath = resolve(root, "CHANGELOG.md");

function sh(cmd: string): string {
  return execSync(cmd, { cwd: root, encoding: "utf8" }).trim();
}

function lastTag(): string | undefined {
  try {
    return sh("git describe --tags --abbrev=0");
  } catch {
    return undefined;
  }
}

function collectCommits(since?: string): string[] {
  const range = since ? `${since}..HEAD` : "HEAD";
  const raw = sh(`git log ${range} --pretty=format:%s`);
  if (!raw) return [];
  return raw.split("\n").map((l) => l.trim()).filter(Boolean);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildSection(commits: string[]): string {
  const date = today();
  const bullet = commits.length
    ? commits.map((c) => `  - ${c}`).join("\n")
    : "  - (no commits since last tag)";
  return `## Unreleased – ${date}\n\n${bullet}\n`;
}

function updateChangelog(section: string): void {
  const header = "# Changelog\n";
  let existing = existsSync(changelogPath) ? readFileSync(changelogPath, "utf8") : "";
  if (!existing.startsWith("# ")) existing = header + "\n" + existing;

  // Idempotent: drop any existing "Unreleased" section before re-adding.
  // Done line-by-line so the *whole* section (heading + bullets) is removed,
  // stopping at the next `## ` heading. A regex with a `/m`-anchored `$`
  // cannot do this reliably: `/m` makes `$` match at every line boundary, so
  // a `[\s\S]*?(?=\n## |\n*$)` pattern only deleted the heading line and left
  // the bullet block behind -- producing duplicate bullet blocks on every
  // re-run.
  const keptLines: string[] = [];
  let inUnreleased = false;
  for (const line of existing.split("\n")) {
    if (line.startsWith("## Unreleased")) {
      inUnreleased = true;
      continue;
    }
    if (inUnreleased && line.startsWith("## ")) inUnreleased = false;
    if (!inUnreleased) keptLines.push(line);
  }
  existing = keptLines.join("\n");

  const [, ...rest] = existing.split("\n");
  const newContent = [header.trim(), "", section.trim(), "", rest.join("\n").replace(/^\n+/, "")].join("\n");
  writeFileSync(changelogPath, newContent.endsWith("\n") ? newContent : newContent + "\n");
  console.log(`Updated ${changelogPath}`);
}

const tag = lastTag();
const commits = collectCommits(tag);
updateChangelog(buildSection(commits));
