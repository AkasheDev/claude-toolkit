#!/usr/bin/env node
// drift.mjs — Audit drift tracking for project-audit.
//
// Snapshots the current findings and compares audits over time so you can see
// which issues are new, fixed, or still open across commits/runs. Uses a plain
// JSON store (no native deps) at <root>/.project-audit/history.json — portable
// across every Node version that ships with Claude Code.
//
// Usage:
//   node drift.mjs baseline [rootDir] [--label "before refactor"]
//   node drift.mjs compare  [rootDir] [--json]
//   node drift.mjs history  [rootDir] [--json]
//
// "baseline" reads the current .project-audit/findings/*.json, stores a snapshot.
// "compare"  diffs current findings against the most recent snapshot.
// "history"  lists all stored snapshots.

import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const cmd = args[0];
const asJson = args.includes("--json");
const labelIdx = args.indexOf("--label");
const label = labelIdx !== -1 ? args[labelIdx + 1] : "";
const root = args.slice(1).find((a) => !a.startsWith("--") && a !== label) || process.cwd();

const auditDir = join(root, ".project-audit");
const findingsDir = join(auditDir, "findings");
const historyPath = join(auditDir, "history.json");

function loadCurrentFindings() {
  if (!existsSync(findingsDir)) return [];
  const out = [];
  for (const fname of readdirSync(findingsDir)) {
    if (!fname.endsWith(".json")) continue;
    let data;
    try { data = JSON.parse(readFileSync(join(findingsDir, fname), "utf8")); } catch { continue; }
    if (!Array.isArray(data.findings)) continue;
    for (const f of data.findings) {
      if (!f.file || !f.title) continue;
      out.push({
        category: data.category,
        severity: String(f.severity || "medium").toLowerCase(),
        file: f.file,
        line: f.line ?? null,
        title: f.title,
        confidence: String(f.confidence || "confirmed").toLowerCase(),
        // stable identity for diffing: category + location + title
        key: `${data.category}|${f.file}:${f.line ?? "-"}|${f.title}`,
      });
    }
  }
  return out;
}

function loadHistory() {
  if (!existsSync(historyPath)) return { snapshots: [] };
  try { return JSON.parse(readFileSync(historyPath, "utf8")); } catch { return { snapshots: [] }; }
}

function saveHistory(h) {
  if (!existsSync(auditDir)) mkdirSync(auditDir, { recursive: true });
  writeFileSync(historyPath, JSON.stringify(h, null, 2) + "\n");
}

function summarize(findings) {
  const c = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of findings) if (f.severity in c) c[f.severity]++;
  return c;
}

if (cmd === "baseline") {
  const findings = loadCurrentFindings();
  const history = loadHistory();
  const snapshot = {
    id: history.snapshots.length + 1,
    at: new Date().toISOString(),
    label,
    counts: summarize(findings),
    total: findings.length,
    keys: findings.map((f) => f.key),
  };
  history.snapshots.push(snapshot);
  saveHistory(history);
  if (asJson) { console.log(JSON.stringify(snapshot, null, 2)); }
  else {
    console.log(`Baseline #${snapshot.id} saved${label ? ` ("${label}")` : ""}: ${snapshot.total} findings ` +
      `(${snapshot.counts.critical} critical, ${snapshot.counts.high} high).`);
  }
} else if (cmd === "compare") {
  const current = loadCurrentFindings();
  const history = loadHistory();
  const prev = history.snapshots[history.snapshots.length - 1];
  if (!prev) { console.error("No baseline snapshot yet. Run: drift.mjs baseline"); process.exit(2); }

  const prevKeys = new Set(prev.keys);
  const currKeys = new Set(current.map((f) => f.key));
  const newFindings = current.filter((f) => !prevKeys.has(f.key));
  const fixed = prev.keys.filter((k) => !currKeys.has(k));
  const stillOpen = current.filter((f) => prevKeys.has(f.key));

  const result = {
    baseline: { id: prev.id, at: prev.at, label: prev.label, total: prev.total },
    current: { total: current.length, counts: summarize(current) },
    new: newFindings.length,
    fixed: fixed.length,
    stillOpen: stillOpen.length,
    newFindings: newFindings.map((f) => ({ severity: f.severity, category: f.category, at: `${f.file}:${f.line ?? "-"}`, title: f.title })),
    fixedFindings: fixed.map((k) => k.split("|")).map(([category, at, title]) => ({ category, at, title })),
  };

  if (asJson) { console.log(JSON.stringify(result, null, 2)); }
  else {
    console.log(`## Audit Drift vs baseline #${prev.id}${prev.label ? ` ("${prev.label}")` : ""} (${prev.at})`);
    console.log(`- 🟢 Fixed since baseline: ${result.fixed}`);
    console.log(`- 🔴 New since baseline: ${result.new}`);
    console.log(`- ⚪ Still open: ${result.stillOpen}`);
    if (result.newFindings.length) {
      console.log(`\n### New findings`);
      for (const f of result.newFindings) console.log(`- [${f.severity}] ${f.category} — ${f.at} — ${f.title}`);
    }
    if (result.fixedFindings.length) {
      console.log(`\n### Fixed findings`);
      for (const f of result.fixedFindings) console.log(`- ${f.category} — ${f.at} — ${f.title}`);
    }
  }
} else if (cmd === "history") {
  const history = loadHistory();
  if (asJson) { console.log(JSON.stringify(history, null, 2)); }
  else {
    if (!history.snapshots.length) { console.log("No snapshots yet."); process.exit(0); }
    console.log("## Audit history");
    for (const s of history.snapshots) {
      console.log(`- #${s.id} ${s.at}${s.label ? ` "${s.label}"` : ""} — ${s.total} findings ` +
        `(${s.counts.critical}C/${s.counts.high}H/${s.counts.medium}M/${s.counts.low}L)`);
    }
  }
} else {
  console.error("Usage: drift.mjs <baseline|compare|history> [rootDir] [--label ...] [--json]");
  process.exit(2);
}
