#!/usr/bin/env node
// map-project.mjs — Static project mapper for project-audit agents.
//
// Walks a project tree (respecting common ignore dirs), detects languages and
// frameworks from file extensions + dependency manifests, and emits a compact
// JSON map that agents read before scanning so they don't each re-derive it.
//
// Usage:
//   node map-project.mjs [rootDir] [--json] [--max-files N]
//
// Defaults: rootDir = cwd, human-readable summary unless --json is passed.
// Zero dependencies — runs on the Node that ships with Claude Code.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname, relative, basename } from "node:path";

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const maxFilesIdx = args.indexOf("--max-files");
const MAX_FILES = maxFilesIdx !== -1 ? parseInt(args[maxFilesIdx + 1], 10) : 20000;
const root = args.find((a) => !a.startsWith("--") && a !== String(MAX_FILES)) || process.cwd();

const IGNORE_DIRS = new Set([
  "node_modules", ".git", ".hg", ".svn", "dist", "build", "out", "target",
  ".next", ".nuxt", ".venv", "venv", "__pycache__", ".pytest_cache",
  "vendor", "coverage", ".idea", ".vscode", "bin", "obj", ".cache",
  ".gradle", "Pods", "DerivedData",
]);

// extension -> language
const EXT_LANG = {
  ".js": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript",
  ".jsx": "JavaScript", ".ts": "TypeScript", ".tsx": "TypeScript",
  ".py": "Python", ".rb": "Ruby", ".php": "PHP", ".go": "Go",
  ".rs": "Rust", ".java": "Java", ".kt": "Kotlin", ".cs": "C#",
  ".cpp": "C++", ".cc": "C++", ".c": "C", ".h": "C/C++",
  ".swift": "Swift", ".scala": "Scala", ".ex": "Elixir", ".exs": "Elixir",
  ".dart": "Dart", ".vue": "Vue", ".svelte": "Svelte",
  ".sql": "SQL", ".sh": "Shell", ".ps1": "PowerShell",
};

// manifest file -> [ecosystem, how to read deps]
const MANIFESTS = {
  "package.json": "npm",
  "requirements.txt": "pip",
  "pyproject.toml": "pip",
  "Pipfile": "pip",
  "go.mod": "gomod",
  "Cargo.toml": "cargo",
  "composer.json": "composer",
  "Gemfile": "bundler",
  "pom.xml": "maven",
  "build.gradle": "gradle",
  "build.gradle.kts": "gradle",
  "*.csproj": "nuget",
};

// dependency name substring -> framework label
const FRAMEWORK_HINTS = [
  ["react", "React"], ["next", "Next.js"], ["vue", "Vue"], ["nuxt", "Nuxt"],
  ["svelte", "Svelte"], ["@angular/core", "Angular"], ["express", "Express"],
  ["fastify", "Fastify"], ["koa", "Koa"], ["nestjs", "NestJS"], ["@nestjs", "NestJS"],
  ["django", "Django"], ["flask", "Flask"], ["fastapi", "FastAPI"],
  ["rails", "Ruby on Rails"], ["laravel", "Laravel"], ["symfony", "Symfony"],
  ["spring", "Spring"], ["gin-gonic", "Gin"], ["actix", "Actix"],
  ["axum", "Axum"], ["asp.net", "ASP.NET"], ["microsoft.aspnetcore", "ASP.NET Core"],
];

const langCount = {};
let fileCount = 0;
let truncated = false;
const manifestsFound = [];
const files = [];

function walk(dir) {
  if (fileCount >= MAX_FILES) { truncated = true; return; }
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); }
  catch { return; }
  for (const e of entries) {
    if (fileCount >= MAX_FILES) { truncated = true; return; }
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (IGNORE_DIRS.has(e.name) || e.name.startsWith(".")) {
        if (IGNORE_DIRS.has(e.name)) continue;
      }
      walk(full);
    } else if (e.isFile()) {
      fileCount++;
      const rel = relative(root, full);
      const ext = extname(e.name).toLowerCase();
      const lang = EXT_LANG[ext];
      if (lang) langCount[lang] = (langCount[lang] || 0) + 1;
      files.push(rel);
      // manifest match (exact name or *.csproj)
      const name = basename(e.name);
      let eco = MANIFESTS[name];
      if (!eco && name.endsWith(".csproj")) eco = MANIFESTS["*.csproj"];
      if (eco) manifestsFound.push({ path: rel, ecosystem: eco, full });
    }
  }
}

function extractDeps(manifest) {
  const deps = new Set();
  let text = "";
  try { text = readFileSync(manifest.full, "utf8"); } catch { return []; }
  try {
    if (manifest.ecosystem === "npm" || manifest.ecosystem === "composer") {
      const json = JSON.parse(text);
      for (const k of ["dependencies", "devDependencies", "require", "require-dev", "peerDependencies"]) {
        if (json[k]) Object.keys(json[k]).forEach((d) => deps.add(d));
      }
    } else if (manifest.ecosystem === "pip") {
      // requirements.txt lines, or naive scan of pyproject/Pipfile
      for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z0-9_.\-]+)\s*(==|>=|<=|~=|>|<|\[|$)/);
        if (m && !line.trim().startsWith("#")) deps.add(m[1].toLowerCase());
      }
    } else if (manifest.ecosystem === "gomod") {
      for (const line of text.split(/\r?\n/)) {
        const m = line.match(/^\s*([\w.\-/]+)\s+v\d/);
        if (m) deps.add(m[1]);
      }
    } else if (manifest.ecosystem === "cargo") {
      let inDeps = false;
      for (const line of text.split(/\r?\n/)) {
        if (/^\[.*dependencies.*\]/.test(line)) { inDeps = true; continue; }
        if (/^\[/.test(line)) { inDeps = false; continue; }
        if (inDeps) { const m = line.match(/^\s*([\w\-]+)\s*=/); if (m) deps.add(m[1]); }
      }
    } else {
      // maven/gradle/nuget/bundler: best-effort substring scan for framework hints only
      for (const [needle] of FRAMEWORK_HINTS) {
        if (text.toLowerCase().includes(needle)) deps.add(needle);
      }
    }
  } catch { /* ignore parse errors, deps stays partial */ }
  return [...deps];
}

walk(root);

const allDeps = new Set();
const manifests = manifestsFound.map((m) => {
  const deps = extractDeps(m);
  deps.forEach((d) => allDeps.add(d.toLowerCase()));
  return { path: m.path, ecosystem: m.ecosystem, dependencyCount: deps.length };
});

const frameworks = new Set();
for (const [needle, label] of FRAMEWORK_HINTS) {
  for (const d of allDeps) if (d.includes(needle)) { frameworks.add(label); break; }
}

const languages = Object.entries(langCount)
  .sort((a, b) => b[1] - a[1])
  .map(([name, count]) => ({ name, files: count }));

const result = {
  root,
  scannedFiles: fileCount,
  truncated,
  languages,
  primaryLanguage: languages[0]?.name || "unknown",
  frameworks: [...frameworks],
  manifests,
  entryPointHints: files
    .filter((f) => /(^|[\\/])(main|index|app|server|program)\.(js|mjs|ts|tsx|py|go|rs|cs|rb|php)$/i.test(f))
    .slice(0, 50),
};

if (asJson) {
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
} else {
  console.log(`Project: ${result.root}`);
  console.log(`Files scanned: ${result.scannedFiles}${truncated ? " (truncated)" : ""}`);
  console.log(`Primary language: ${result.primaryLanguage}`);
  console.log(`Languages: ${languages.map((l) => `${l.name} (${l.files})`).join(", ") || "none"}`);
  console.log(`Frameworks: ${result.frameworks.join(", ") || "none detected"}`);
  console.log(`Manifests: ${manifests.map((m) => `${m.path} [${m.ecosystem}, ${m.dependencyCount} deps]`).join(", ") || "none"}`);
  if (result.entryPointHints.length) console.log(`Entry points: ${result.entryPointHints.join(", ")}`);
}
