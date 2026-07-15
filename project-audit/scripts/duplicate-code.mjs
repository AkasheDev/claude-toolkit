#!/usr/bin/env node
// duplicate-code.mjs — Structural duplicate-code detection via line-hashing.
//
// Rather than telling an agent "look for copy-pasted logic" and hoping it
// happens to notice, this does a real sliding-window comparison: normalize
// each line (strip whitespace/trailing punctuation noise), hash consecutive
// windows of N lines, and report any window hash that recurs at 2+ distinct
// locations across the project. This is the same core technique tools like
// jscpd/PMD-CPD use, simplified to be language-agnostic and dependency-free.
//
// Usage:
//   node duplicate-code.mjs [rootDir] [--json] [--window 6] [--min-chars 60]
//
// --window     number of consecutive normalized lines per comparison block (default 6)
// --min-chars  skip windows whose total normalized length is below this (avoids
//              flagging trivial repeated boilerplate like "}\n}\n}")

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";
import { createHash } from "node:crypto";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const winIdx = args.indexOf("--window");
const WINDOW = winIdx !== -1 ? parseInt(args[winIdx + 1], 10) : 6;
const minCharsIdx = args.indexOf("--min-chars");
const MIN_CHARS = minCharsIdx !== -1 ? parseInt(args[minCharsIdx + 1], 10) : 60;
const root = args.find((a) => !a.startsWith("--") && a !== String(WINDOW) && a !== String(MIN_CHARS)) || process.cwd();

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", "target", ".next", ".nuxt",
  ".venv", "venv", "__pycache__", "vendor", "coverage",
]);
const CODE_EXTS = new Set([".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".py", ".rb", ".go", ".java", ".cs", ".php"]);

function normalizeLine(line) {
  return line.trim().replace(/\s+/g, " ");
}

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

const files = [];
walk(root, files);

// hash -> [{file, startLine, text}]
const windows = new Map();

for (const full of files) {
  let text;
  try {
    if (statSync(full).size > 1_500_000) continue;
    text = readFileSync(full, "utf8");
  } catch { continue; }
  const rel = relative(root, full);
  const rawLines = text.split(/\r?\n/);
  const normalized = rawLines.map(normalizeLine);

  for (let i = 0; i + WINDOW <= normalized.length; i++) {
    const slice = normalized.slice(i, i + WINDOW);
    // skip windows that are mostly blank/trivial (braces, single tokens)
    const meaningfulChars = slice.join("").length;
    if (meaningfulChars < MIN_CHARS) continue;
    const blankCount = slice.filter((l) => l.length === 0).length;
    if (blankCount > WINDOW / 2) continue;

    const key = slice.join("\n");
    const hash = createHash("sha1").update(key).digest("hex");
    if (!windows.has(hash)) windows.set(hash, []);
    windows.get(hash).push({ file: rel, startLine: i + 1, sample: rawLines.slice(i, i + WINDOW).join("\n") });
  }
}

const duplicateGroups = [];
for (const [hash, locations] of windows) {
  // dedupe overlapping windows from the SAME file that are adjacent (part of one bigger duplicate block)
  const byFile = new Map();
  for (const loc of locations) {
    if (!byFile.has(loc.file)) byFile.set(loc.file, []);
    byFile.get(loc.file).push(loc);
  }
  const distinctFiles = byFile.size;
  const totalLocations = locations.length;
  // only interesting if it appears in 2+ distinct files, OR 2+ non-adjacent spots in the same file
  let interesting = distinctFiles >= 2;
  if (!interesting && distinctFiles === 1) {
    const lines = [...byFile.values()][0].map((l) => l.startLine).sort((a, b) => a - b);
    interesting = lines.some((l, idx) => idx > 0 && l - lines[idx - 1] > WINDOW);
  }
  if (interesting) {
    duplicateGroups.push({
      lines: WINDOW,
      occurrences: totalLocations,
      locations: locations.map((l) => ({ file: l.file, line: l.startLine })),
      sample: locations[0].sample,
    });
  }
}

// Merge consecutive overlapping windows (same set of files, each location's
// line exactly 1 greater than the previous group's) into a single span, so a
// 20-line duplicate block is reported once instead of as ~15 overlapping hits.
function locationSignature(locations) {
  return locations.map((l) => l.file).sort().join("|");
}

duplicateGroups.sort((a, b) => {
  const sigCmp = locationSignature(a.locations).localeCompare(locationSignature(b.locations));
  if (sigCmp !== 0) return sigCmp;
  return a.locations[0].line - b.locations[0].line;
});

const merged = [];
for (const g of duplicateGroups) {
  const prev = merged[merged.length - 1];
  const sameSig = prev && locationSignature(prev.locations) === locationSignature(g.locations);
  const consecutive = sameSig && g.locations.every((loc, i) => {
    const prevLoc = prev.locations.find((p) => p.file === loc.file);
    return prevLoc && loc.line === prevLoc.line + prev.addedWindows;
  });
  if (consecutive) {
    prev.addedWindows += 1;
    prev.lines += 1;
  } else {
    merged.push({ ...g, addedWindows: 1 });
  }
}
for (const g of merged) delete g.addedWindows;

merged.sort((a, b) => b.occurrences - a.occurrences);

const out = { root, window: WINDOW, filesScanned: files.length, duplicateGroups: merged.slice(0, 200) };

if (asJson) {
  process.stdout.write(JSON.stringify(out, null, 2) + "\n");
} else {
  console.log(`Scanned ${files.length} files for duplicate ${WINDOW}-line blocks.`);
  if (!merged.length) console.log("No structural duplicates found.");
  for (const g of merged) {
    console.log(`\n${g.occurrences}x occurrences (${g.lines} lines each):`);
    for (const loc of g.locations) console.log(`  - ${loc.file}:${loc.line}`);
  }
}
