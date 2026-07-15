#!/usr/bin/env node
// secret-scanner.mjs — Entropy-based secret detection.
//
// Plain grep for "key|secret|password" either misses obfuscated variable names
// or drowns in false positives on every config line. This script does what
// grep alone can't cheaply do: it finds candidate string literals assigned to
// suspicious-looking names OR matching known secret formats, then computes
// the actual Shannon entropy of the candidate string to separate real
// high-entropy secrets ("a3f9K2mZ8pQ1xR7vL0eW") from low-entropy noise
// ("password123", "my-app-name", "TODO"). Zero dependencies.
//
// Usage:
//   node secret-scanner.mjs [rootDir] [--json] [--min-entropy 3.5]
//
// Exit code 0 always (this is an analysis tool, not a gate).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname, relative } from "node:path";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const entropyIdx = args.indexOf("--min-entropy");
const MIN_ENTROPY = entropyIdx !== -1 ? parseFloat(args[entropyIdx + 1]) : 3.5;
const root = args.find((a) => !a.startsWith("--") && a !== String(MIN_ENTROPY)) || process.cwd();

const IGNORE_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", "target", ".next", ".nuxt",
  ".venv", "venv", "__pycache__", "vendor", "coverage", ".idea", ".vscode",
]);
const SCAN_EXTS = new Set([
  ".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".py", ".rb", ".php", ".go",
  ".rs", ".java", ".kt", ".cs", ".yml", ".yaml", ".env", ".json", ".toml",
  ".ini", ".sh", ".ps1",
]);

// Known secret FORMATS — high-confidence regardless of entropy.
const FORMAT_PATTERNS = [
  { name: "AWS Access Key ID", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "AWS Secret Access Key (assignment)", re: /aws_secret_access_key\s*[:=]\s*['"]?([A-Za-z0-9/+=]{40})['"]?/gi },
  { name: "Private key block", re: /-----BEGIN (RSA |EC |OPENSSH |DSA |)PRIVATE KEY-----/g },
  { name: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { name: "Slack token", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: "JWT", re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: "Generic API key/secret/token assignment", re: /\b((?:api|secret|access|client)[-_]?(?:key|token|secret)|password|passwd|pwd)\s*[:=]\s*['"]([^'"\s]{8,})['"]/gi, captureGroup: 2 },
];

// Placeholder/false-positive filters — never flag these even if they match a format.
const PLACEHOLDER_RE = /^(your[-_]?|my[-_]?|example|test|dummy|placeholder|xxx+|changeme|<.*>|\$\{.*\}|process\.env)/i;

function shannonEntropy(str) {
  if (!str) return 0;
  const freq = {};
  for (const ch of str) freq[ch] = (freq[ch] || 0) + 1;
  const len = str.length;
  let entropy = 0;
  for (const count of Object.values(freq)) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function walk(dir, out) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (IGNORE_DIRS.has(e.name)) continue;
      walk(full, out);
    } else if (e.isFile() && SCAN_EXTS.has(extname(e.name).toLowerCase())) {
      out.push(full);
    }
  }
}

const files = [];
walk(root, files);

const findings = [];
for (const full of files) {
  let text;
  try {
    if (statSync(full).size > 2_000_000) continue; // skip huge files
    text = readFileSync(full, "utf8");
  } catch { continue; }
  const rel = relative(root, full);
  const lines = text.split(/\r?\n/);

  for (const { name, re, captureGroup } of FORMAT_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const candidate = captureGroup ? m[captureGroup] : m[0];
      if (!candidate || PLACEHOLDER_RE.test(candidate)) continue;
      const entropy = shannonEntropy(candidate);
      // format-matched candidates are reported even at moderate entropy,
      // since the format itself (AWS key shape, private key header, JWT shape) is the signal.
      const isStructural = ["AWS Access Key ID", "Private key block", "GitHub token", "Slack token", "JWT"].includes(name);
      if (!isStructural && entropy < MIN_ENTROPY) continue;

      const upToMatch = text.slice(0, m.index);
      const lineNum = upToMatch.split(/\r?\n/).length;
      findings.push({
        file: rel,
        line: lineNum,
        format: name,
        entropy: Math.round(entropy * 100) / 100,
        preview: candidate.length > 12 ? `${candidate.slice(0, 6)}...${candidate.slice(-4)}` : "***",
      });
    }
  }
}

const result = { root, filesScanned: files.length, minEntropy: MIN_ENTROPY, findings };

if (asJson) {
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
} else {
  console.log(`Scanned ${files.length} files for secrets (min entropy ${MIN_ENTROPY}).`);
  if (!findings.length) console.log("No candidate secrets found.");
  for (const f of findings) {
    console.log(`${f.file}:${f.line} — ${f.format} (entropy ${f.entropy}) — ${f.preview}`);
  }
}
