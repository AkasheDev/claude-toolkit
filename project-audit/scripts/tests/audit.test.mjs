// Tests for project-audit scripts. Run with: node --test
// Zero dependencies — uses the built-in node:test runner.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = dirname(dirname(fileURLToPath(import.meta.url)));
const MAP = join(scriptsDir, "map-project.mjs");
const AGG = join(scriptsDir, "aggregate.mjs");
const DRIFT = join(scriptsDir, "drift.mjs");
const SECRETS = join(scriptsDir, "secret-scanner.mjs");
const COMPLEXITY = join(scriptsDir, "complexity.mjs");
const DUPES = join(scriptsDir, "duplicate-code.mjs");

function run(script, args) {
  return execFileSync("node", [script, ...args], { encoding: "utf8" });
}

function newFixture() {
  const dir = mkdtempSync(join(tmpdir(), "pa-test-"));
  return dir;
}

function writeFindings(root, category, findings) {
  const fdir = join(root, ".project-audit", "findings");
  mkdirSync(fdir, { recursive: true });
  writeFileSync(join(fdir, `${category}.json`), JSON.stringify({
    category, agent: `audit-${category}`, generatedAt: new Date().toISOString(), findings,
  }));
}

test("map-project detects languages, frameworks, manifests", () => {
  const dir = newFixture();
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "node_modules", "react"), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({
      dependencies: { react: "^18", express: "^4" },
    }));
    writeFileSync(join(dir, "src", "index.js"), "console.log(1)");
    writeFileSync(join(dir, "node_modules", "react", "index.js"), "ignored");

    const out = JSON.parse(run(MAP, [dir, "--json"]));
    assert.equal(out.scannedFiles, 2, "should skip node_modules");
    assert.ok(out.languages.some((l) => l.name === "JavaScript"));
    assert.deepEqual(out.frameworks.sort(), ["Express", "React"]);
    assert.equal(out.manifests[0].ecosystem, "npm");
    assert.equal(out.manifests[0].dependencyCount, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("aggregate merges, dedupes by file:line, sorts by severity", () => {
  const dir = newFixture();
  try {
    writeFindings(dir, "vulnerability", [
      { severity: "medium", file: "a.js", line: 5, title: "Secret", detail: "x", fix: "env", confidence: "potential" },
      { severity: "critical", file: "b.js", line: 42, title: "SQLi", detail: "x", fix: "param", confidence: "confirmed" },
    ]);
    writeFindings(dir, "attack-surface", [
      { severity: "critical", file: "b.js", line: 42, title: "Auth bypass", detail: "x", fix: "mw", confidence: "confirmed" },
    ]);

    const out = JSON.parse(run(AGG, [dir, "--json"]));
    assert.equal(out.total, 2, "b.js:42 deduped to one row");
    assert.equal(out.findings[0].severity, "critical", "critical sorts first");
    const deduped = out.findings.find((f) => f.file === "b.js");
    assert.ok(deduped.overlaps.length === 1, "overlap recorded");
    assert.equal(out.counts.critical, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("aggregate survives invalid JSON with a warning", () => {
  const dir = newFixture();
  try {
    const fdir = join(dir, ".project-audit", "findings");
    mkdirSync(fdir, { recursive: true });
    writeFileSync(join(fdir, "broken.json"), "{ not json");
    writeFindings(dir, "bug", [
      { severity: "high", file: "u.js", line: 1, title: "NPE", detail: "x", fix: "guard", confidence: "confirmed" },
    ]);
    const out = JSON.parse(run(AGG, [dir, "--json"]));
    assert.equal(out.total, 1);
    assert.ok(out.warnings.some((w) => w.includes("broken.json")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("drift baseline then compare detects new and fixed", () => {
  const dir = newFixture();
  try {
    writeFindings(dir, "vulnerability", [
      { severity: "critical", file: "b.js", line: 42, title: "SQLi", detail: "x", fix: "param", confidence: "confirmed" },
    ]);
    run(DRIFT, ["baseline", dir, "--label", "t"]);

    // fix SQLi, add a new finding
    writeFindings(dir, "vulnerability", [
      { severity: "low", file: "log.js", line: 3, title: "Leak", detail: "x", fix: "sanitize", confidence: "confirmed" },
    ]);
    const out = JSON.parse(run(DRIFT, ["compare", dir, "--json"]));
    assert.equal(out.new, 1);
    assert.equal(out.fixed, 1);
    assert.equal(out.newFindings[0].title, "Leak");
    assert.equal(out.fixedFindings[0].title, "SQLi");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("secret-scanner flags high-entropy secrets and structural formats, ignores placeholders", () => {
  const dir = newFixture();
  try {
    writeFileSync(join(dir, "config.js"), [
      `const apiKey = "aK9x2mZ8pQ1vR7wL0eNt3cJ5uY6hF4b";`,
      `const password = "changeme";`,
      `const awsKey = "AKIAABCDEFGHIJKLMNOP";`,
      `const dummy = "your-secret-here";`,
    ].join("\n"));

    const out = JSON.parse(run(SECRETS, [dir, "--json"]));
    const formats = out.findings.map((f) => f.format);
    assert.ok(formats.includes("AWS Access Key ID"), "should catch AWS key by format");
    assert.ok(formats.includes("Generic API key/secret/token assignment"), "should catch high-entropy generic key");
    assert.equal(out.findings.length, 2, "should ignore the low-entropy placeholder and the 'changeme' password");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("secret-scanner computes real Shannon entropy (higher for random, lower for repetitive)", () => {
  const dir = newFixture();
  try {
    writeFileSync(join(dir, "a.js"), `const apiToken = "aaaaaaaaaaaaaaaaaaaaaaaaa";`); // low entropy, repetitive
    const lowOut = JSON.parse(run(SECRETS, [dir, "--json", "--min-entropy", "0"]));
    const lowFinding = lowOut.findings.find((f) => f.format.includes("Generic"));
    assert.ok(lowFinding.entropy < 1, "repeated single character has near-zero entropy");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("complexity flags a genuinely branchy function, ignores a trivial one, never misidentifies keywords as function names", () => {
  const dir = newFixture();
  try {
    writeFileSync(join(dir, "logic.js"), [
      "function simple(x) {",
      "  return x + 1;",
      "}",
      "",
      "function messy(a, b, c, d, e) {",
      "  if (a) {",
      "    if (b) { console.log(1); } else if (c) { console.log(2); }",
      "  } else if (d) {",
      "    for (let i = 0; i < 10; i++) {",
      "      if (i % 2 === 0 && e) { console.log(3); }",
      "      else if (i % 3 === 0 || e) { console.log(4); }",
      "    }",
      "  }",
      "  switch (a) {",
      "    case 1: console.log('one'); break;",
      "    case 2: console.log('two'); break;",
      "  }",
      "  try { doSomething(); } catch (err) { console.log(err); }",
      "  return a ? b : c;",
      "}",
    ].join("\n"));

    const out = JSON.parse(run(COMPLEXITY, [dir, "--json", "--threshold", "5"]));
    const names = out.findings.map((f) => f.name);
    assert.ok(names.includes("messy"), "should flag the branchy function");
    assert.ok(!names.includes("simple"), "should not flag the trivial function below threshold");
    assert.ok(!names.includes("if") && !names.includes("for"), "must never mistake control-flow keywords for function names");
    const messyFinding = out.findings.find((f) => f.name === "messy");
    assert.equal(out.findings.filter((f) => f.name === "messy").length, 1, "must not double-count the same function");
    assert.ok(messyFinding.complexity >= 10, "branchy function should score high complexity");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("duplicate-code merges consecutive overlapping windows into one span across two files", () => {
  const dir = newFixture();
  try {
    writeFileSync(join(dir, "a.js"), [
      "function validateUser(user) {",
      "  if (!user.email) {",
      '    throw new Error("email required");',
      "  }",
      "  if (!user.name) {",
      '    throw new Error("name required");',
      "  }",
      "  return true;",
      "}",
    ].join("\n"));
    writeFileSync(join(dir, "b.js"), [
      "function checkAccount(user) {",
      "  if (!user.email) {",
      '    throw new Error("email required");',
      "  }",
      "  if (!user.name) {",
      '    throw new Error("name required");',
      "  }",
      "  return true;",
      "}",
    ].join("\n"));

    const out = JSON.parse(run(DUPES, [dir, "--json", "--window", "4", "--min-chars", "20"]));
    assert.equal(out.duplicateGroups.length, 1, "overlapping windows should merge into a single span");
    const group = out.duplicateGroups[0];
    assert.equal(group.occurrences, 2);
    assert.ok(group.lines >= 7, "merged span should cover the full duplicated block, not just one window");
    const files = group.locations.map((l) => l.file).sort();
    assert.deepEqual(files, ["a.js", "b.js"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
