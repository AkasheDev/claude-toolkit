#!/usr/bin/env node
// aggregate.mjs — Merge per-agent findings files into one prioritized report.
//
// Reads every *.json in <root>/.project-audit/findings/, validates against the
// findings schema (see schema.md), deduplicates by file:line, sorts by severity,
// and prints either a markdown report (default) or a merged JSON blob (--json).
//
// Usage:
//   node aggregate.mjs [rootDir] [--json]
//
// Exit codes: 0 = ran (even with validation warnings), 2 = no findings dir.
// Zero dependencies.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const root = args.find((a) => !a.startsWith("--")) || process.cwd();
const findingsDir = join(root, ".project-audit", "findings");

const CATEGORIES = {
  vulnerability: "Vulnerability",
  bug: "Bug",
  conflict: "Conflict",
  flow: "Flow",
  gap: "Gap",
  redundancy: "Redundancy",
  "attack-surface": "Attack Surface",
  performance: "Performance",
  dependencies: "Dependencies",
  "api-consistency": "API Consistency",
  "test-coverage": "Test Coverage",
  docs: "Documentation",
  accessibility: "Accessibility",
  infra: "Infrastructure",
};
const SEV_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
const SEV_EMOJI = { critical: "🔴", high: "🟠", medium: "🟡", low: "🔵" };

if (!existsSync(findingsDir)) {
  console.error(`No findings directory at ${findingsDir}. Run the audit agents first.`);
  process.exit(2);
}

const warnings = [];
const all = [];

for (const fname of readdirSync(findingsDir)) {
  if (!fname.endsWith(".json")) continue;
  const fpath = join(findingsDir, fname);
  let data;
  try { data = JSON.parse(readFileSync(fpath, "utf8")); }
  catch (e) { warnings.push(`${fname}: invalid JSON (${e.message})`); continue; }

  if (!CATEGORIES[data.category]) warnings.push(`${fname}: unknown category "${data.category}"`);
  if (!Array.isArray(data.findings)) { warnings.push(`${fname}: missing findings[]`); continue; }

  for (const [i, f] of data.findings.entries()) {
    const where = `${fname}#${i}`;
    if (!f.file) { warnings.push(`${where}: missing file`); continue; }
    if (!f.title) { warnings.push(`${where}: missing title`); continue; }
    let sev = String(f.severity || "").toLowerCase();
    if (!(sev in SEV_ORDER)) { warnings.push(`${where}: bad severity "${f.severity}", defaulting to medium`); sev = "medium"; }
    const conf = String(f.confidence || "confirmed").toLowerCase();
    all.push({
      category: data.category,
      categoryLabel: CATEGORIES[data.category] || data.category,
      agent: data.agent || "unknown",
      severity: sev,
      file: f.file,
      line: f.line ?? null,
      title: f.title,
      detail: f.detail || "",
      fix: f.fix || "",
      confidence: conf,
      meta: f.meta || {},
    });
  }
}

// Deduplicate by file:line — keep the highest-severity entry, note overlaps.
const byLoc = new Map();
for (const f of all) {
  const key = `${f.file}:${f.line ?? "-"}`;
  const existing = byLoc.get(key);
  if (!existing) { byLoc.set(key, { ...f, overlaps: [] }); continue; }
  // record the overlap on whichever we keep
  const keep = SEV_ORDER[f.severity] < SEV_ORDER[existing.severity] ? f : existing;
  const drop = keep === f ? existing : f;
  const merged = keep === f ? { ...f, overlaps: existing.overlaps } : existing;
  merged.overlaps.push(`${drop.categoryLabel} (${drop.agent})`);
  byLoc.set(key, merged);
}

const merged = [...byLoc.values()].sort((a, b) => {
  const s = SEV_ORDER[a.severity] - SEV_ORDER[b.severity];
  if (s !== 0) return s;
  return a.file.localeCompare(b.file);
});

const counts = { critical: 0, high: 0, medium: 0, low: 0 };
for (const f of merged) counts[f.severity]++;

if (asJson) {
  process.stdout.write(JSON.stringify({ counts, total: merged.length, warnings, findings: merged }, null, 2) + "\n");
  process.exit(0);
}

// Markdown report
const lines = [];
lines.push("## Full Project Audit");
lines.push("### Summary");
lines.push(
  `${merged.length} finding(s): ${counts.critical} critical, ${counts.high} high, ` +
  `${counts.medium} medium, ${counts.low} low.`
);
lines.push("");
lines.push("### Findings");
lines.push("| # | Category | Severity | Location | Issue | Fix |");
lines.push("|---|----------|----------|----------|-------|-----|");
merged.forEach((f, i) => {
  const loc = f.line ? `${f.file}:${f.line}` : f.file;
  const conf = f.confidence === "potential" ? " _(potential)_" : "";
  const overlap = f.overlaps.length ? ` _(also flagged as: ${f.overlaps.join(", ")})_` : "";
  const title = `${f.title}${conf}${overlap}`;
  lines.push(
    `| ${i + 1} | ${f.categoryLabel} | ${SEV_EMOJI[f.severity]} ${f.severity} | ${loc} | ${title} | ${f.fix} |`
  );
});
lines.push("");
lines.push("### Top priority actions");
merged.filter((f) => f.severity === "critical" || f.severity === "high")
  .slice(0, 5)
  .forEach((f, i) => {
    const loc = f.line ? `${f.file}:${f.line}` : f.file;
    lines.push(`${i + 1}. [${f.categoryLabel}] ${f.title} — ${loc}. ${f.fix}`);
  });
if (warnings.length) {
  lines.push("");
  lines.push("### Warnings");
  warnings.forEach((w) => lines.push(`- ${w}`));
}
console.log(lines.join("\n"));
