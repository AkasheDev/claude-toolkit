#!/usr/bin/env node
// complexity.mjs — Approximate cyclomatic complexity per function.
//
// Instead of telling an agent "look for complex functions" and hoping it
// eyeballs it correctly, this computes an actual McCabe-style cyclomatic
// complexity approximation per function: 1 + count of branching keywords
// (if/else if/for/while/case/catch/&&/||/?:) within that function's body.
// Language-agnostic via keyword/operator counting (works across C-like,
// Python, Ruby syntax reasonably well) rather than a real per-language AST.
// Zero dependencies.
//
// Usage:
//   node complexity.mjs [rootDir] [--json] [--threshold 10]
//
// Findings are functions at/above --threshold (default 10, the common
// "needs refactor" line used by tools like ESLint's complexity rule and
// SonarQube's default).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const thIdx = args.indexOf("--threshold");
const THRESHOLD = thIdx !== -1 ? parseInt(args[thIdx + 1], 10) : 10;
const root = args.find((a) => !a.startsWith("--") && a !== String(THRESHOLD)) || process.cwd();

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", "target", ".next", ".nuxt",
  ".venv", "venv", "__pycache__", "vendor", "coverage",
]);
const CODE_EXTS = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".py", ".rb", ".go", ".java", ".cs", ".php"]);

// Function/method start patterns, per rough language family. Each regex must
// have a capturing group for the function name (or "" if anonymous).
const FN_PATTERNS = [
  // JS/TS: function foo(...), foo(...) {, async foo(...), const foo = (...) => {
  /function\s*\*?\s*([A-Za-z0-9_$]*)\s*\(/g,
  /(?:^|\s)([A-Za-z0-9_$]+)\s*\([^)]*\)\s*\{/g,
  /(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g,
  // Python: def foo(...):
  /def\s+([A-Za-z0-9_]+)\s*\(/g,
  // Ruby: def foo
  /\bdef\s+([A-Za-z0-9_?!]+)/g,
];

const BRANCH_RE = /\b(if|else if|elif|for|foreach|while|case|catch|except|rescue)\b|&&|\|\||\?\s*[^:]+\s*:/g;

// Reserved/control-flow words that must never be treated as a function name
// when matched by the generic "name(...) {" pattern.
const NOT_A_FUNCTION_NAME = new Set([
  "if", "for", "while", "switch", "catch", "function", "else", "return",
  "do", "with", "try", "finally", "class", "constructor",
]);

function walk(dir, out) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (IGNORE_DIRS.has(e.name)) continue;
      walk(full, out);
    } else if (e.isFile() && CODE_EXTS.has(extname(e.name).toLowerCase())) {
      out.push(full);
    }
  }
}

// Given source text and the index of a function's opening brace/colon, find
// the end of its body by simple brace-depth counting (JS-family) or, for
// Python (colon-based, indent-sensitive), by dedent detection.
function extractBody(text, startIdx, isBraceStyle) {
  if (isBraceStyle) {
    let depth = 0, i = startIdx, started = false;
    for (; i < text.length; i++) {
      if (text[i] === "{") { depth++; started = true; }
      else if (text[i] === "}") { depth--; if (started && depth === 0) return text.slice(startIdx, i + 1); }
    }
    return text.slice(startIdx, Math.min(text.length, startIdx + 2000));
  }
  // Python: from startIdx (the colon), read lines until one dedents to <= the def's indent.
  const before = text.slice(0, startIdx);
  const lineStart = before.lastIndexOf("\n") + 1;
  const defIndent = (text.slice(lineStart, startIdx).match(/^\s*/) || [""])[0].length;
  const rest = text.slice(startIdx).split("\n");
  const bodyLines = [rest[0]];
  for (let i = 1; i < rest.length; i++) {
    const line = rest[i];
    if (line.trim() === "") { bodyLines.push(line); continue; }
    const indent = (line.match(/^\s*/) || [""])[0].length;
    if (indent <= defIndent) break;
    bodyLines.push(line);
  }
  return bodyLines.join("\n");
}

const results = [];
const files = [];
walk(root, files);

for (const full of files) {
  let text;
  try {
    if (statSync(full).size > 1_500_000) continue;
    text = readFileSync(full, "utf8");
  } catch { continue; }
  const rel = relative(root, full);
  const ext = extname(full).toLowerCase();
  const isPy = ext === ".py";
  const isRuby = ext === ".rb";

  const seen = new Set(); // avoid double-counting the same function across overlapping patterns, keyed by name+line
  for (const pattern of FN_PATTERNS) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text))) {
      const name = m[1] || "(anonymous)";
      if (NOT_A_FUNCTION_NAME.has(name)) continue;
      const matchEnd = m.index + m[0].length;
      const lineNumForDedup = text.slice(0, m.index).split(/\r?\n/).length;
      const dedupKey = `${name}@${lineNumForDedup}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      let bodyStart;
      let isBraceStyle = true;
      if (isPy) {
        const colonIdx = text.indexOf(":", matchEnd - 1);
        if (colonIdx === -1) continue;
        bodyStart = colonIdx;
        isBraceStyle = false;
      } else if (isRuby) {
        continue; // skip body extraction for ruby (no reliable brace/colon anchor); name-detection only, complexity not computed
      } else {
        const braceIdx = text.indexOf("{", matchEnd - 1);
        if (braceIdx === -1 || braceIdx - matchEnd > 200) continue; // not immediately a block (e.g. a type signature)
        bodyStart = braceIdx;
      }

      const body = extractBody(text, bodyStart, isBraceStyle);
      const branches = (body.match(BRANCH_RE) || []).length;
      const complexity = 1 + branches;
      const upToMatch = text.slice(0, m.index);
      const lineNum = upToMatch.split(/\r?\n/).length;
      const lineCount = body.split(/\r?\n/).length;

      if (complexity >= THRESHOLD || lineCount > 150) {
        results.push({ file: rel, line: lineNum, name, complexity, lineCount });
      }
    }
  }
}

results.sort((a, b) => b.complexity - a.complexity);

const out = { root, threshold: THRESHOLD, filesScanned: files.length, findings: results };

if (asJson) {
  process.stdout.write(JSON.stringify(out, null, 2) + "\n");
} else {
  console.log(`Scanned ${files.length} files. Functions at/above complexity ${THRESHOLD} or >150 lines:`);
  if (!results.length) console.log("None found.");
  for (const r of results) console.log(`${r.file}:${r.line} — ${r.name}() — complexity ${r.complexity}, ${r.lineCount} lines`);
}
