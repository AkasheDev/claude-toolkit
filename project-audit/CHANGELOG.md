# Changelog

## 0.3.0

- Added real analysis capability beyond Read/Grep/Bash: `secret-scanner.mjs` (Shannon-entropy-based secret detection), `complexity.mjs` (McCabe-style cyclomatic complexity per function), `duplicate-code.mjs` (structural duplicate-code detection via sliding-window line hashing). All zero-dependency Node, wired into `audit-vulnerabilities`, `audit-performance`, and `audit-redundancy` respectively.
- Added bundled reference data (`scripts/data/`): `cwe-taxonomy.json` (vulnerability pattern → real CWE ID + OWASP 2021 category), `wcag-criteria.json` (WCAG 2.2 success criteria for `audit-accessibility`), `dependency-red-flags.json` (named supply-chain risk heuristics for `audit-dependencies`), `severity-rubric.md` (the shared critical/high/medium/low decision ladder every agent now uses).
- Deepened all 14 agents with worked examples (a concrete finding walked end-to-end, not just a checklist) and, where a script backs them, numeric thresholds tied to real computed values instead of subjective judgment calls.
- Expanded the test suite from 4 to 8 cases; the new tests exercise the new scripts' actual behavior (entropy math, complexity scoring, duplicate merging), not just structural shape.

## 0.2.0

- Restructured from 7 skill-only scans to a full agent + skill architecture: 14 specialist subagents (`agents/`), a context-aware orchestrator skill (`skills/project-audit`) that decides which agents apply and dispatches them in parallel, and 14 single-purpose auto-triggering skills for one-angle requests.
- Added 7 new categories: performance, dependencies, API consistency, test coverage, documentation, accessibility, infrastructure/CI-CD.
- Added a zero-dependency Node backend (`scripts/`): `map-project.mjs` (language/framework/manifest detection), `aggregate.mjs` (merge + dedupe + severity-sort findings), `drift.mjs` (baseline/compare/history snapshots), a shared JSON findings schema, and a `node --test` suite.
- `/scan` command rebuilt as a real orchestrator: maps the project once, decides which agents apply, dispatches in parallel, aggregates into one report.

## 0.1.0

- Initial release: 7 single-purpose scan skills (`scan-vulnerabilities`, `scan-bugs`, `scan-conflicts`, `scan-flow`, `scan-gaps`, `scan-redundancy`, `red-team`), each a self-contained markdown checklist with no supporting scripts.
