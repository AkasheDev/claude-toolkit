# project-audit

A **global** audit plugin, on the scale of a full specialist toolkit: 14 specialist subagents, a context-aware orchestrator, 14 single-purpose auto-triggering skills, a `/scan` command, zero-dependency Node analysis scripts, and drift tracking across runs. Language and framework agnostic. Flags **potential** issues alongside existing ones.

Author: AkaShe

## Architecture

```
project-audit/
├── agents/            14 specialist subagents (read-only + Write, one per angle)
├── skills/
│   ├── project-audit/     orchestrator skill — auto-triggers on general audit requests,
│   │                      decides which agents apply, dispatches, aggregates
│   ├── scan-vulnerabilities/  ┐
│   ├── scan-bugs/             │
│   ├── scan-conflicts/        │
│   ├── scan-flow/             │  14 single-purpose skills — each auto-triggers on
│   ├── scan-gaps/             │  natural language for its own angle and runs ONE
│   ├── scan-redundancy/       │  agent directly, no aggregation needed
│   ├── red-team/              │
│   ├── scan-performance/      │
│   ├── scan-dependencies/     │
│   ├── scan-api-consistency/  │
│   ├── scan-test-coverage/    │
│   ├── scan-docs/             │
│   ├── scan-accessibility/    │
│   └── scan-infra/            ┘
├── commands/scan.md   /scan — the manual full-audit entry point (mirrors the orchestrator skill)
├── CHANGELOG.md
└── scripts/           zero-dependency Node backend
    ├── map-project.mjs      language/framework/manifest/entry-point detection (--json)
    ├── secret-scanner.mjs   Shannon-entropy secret detection — real math, not just grep
    ├── complexity.mjs       McCabe-style cyclomatic complexity per function
    ├── duplicate-code.mjs   structural duplicate-code detection via line-hashing
    ├── aggregate.mjs        merge + dedupe + severity-sort findings into one report
    ├── drift.mjs            baseline / compare / history snapshots
    ├── schema.md            the shared findings JSON contract
    ├── data/                bundled reference data (see below)
    └── tests/               node --test suite (8 tests, no deps)
```

**Two ways in:**
- Say what you want in plain language ("audit this project", "check for security issues", "why is this slow") — the orchestrator skill or the matching single-purpose skill triggers automatically.
- Or run `/scan` directly for the full multi-agent audit, with `/scan baseline` / `/scan compare` / `/scan history` for drift tracking.

**Pipeline (full scan):** map the project once → decide which of the 14 agents actually apply (skip accessibility on a pure API, skip infra with no CI/CD, etc.) → dispatch the relevant agents in parallel, each writing `.project-audit/findings/<category>.json` → aggregate into one deduplicated, severity-ranked report. All scripts run on the Node bundled with Claude Code — nothing to install.

**Real analysis, not just prompting.** Three agents are backed by scripts that compute an actual answer instead of asking Claude to eyeball it:
- `audit-vulnerabilities` runs `secret-scanner.mjs`, which computes real Shannon entropy on candidate string literals to separate genuine high-entropy secrets from low-entropy placeholders like `"changeme"`.
- `audit-performance` runs `complexity.mjs`, which computes real McCabe-style cyclomatic complexity (1 + branch count) per function.
- `audit-redundancy` runs `duplicate-code.mjs`, which hashes sliding windows of normalized lines to find structurally identical blocks across the codebase (the same core technique as jscpd/PMD-CPD).

**Bundled reference data (`scripts/data/`).** Agents don't just reason from their own prose — they look things up: `cwe-taxonomy.json` maps vulnerability patterns to real CWE IDs and OWASP 2021 categories, `wcag-criteria.json` is the actual WCAG 2.2 success-criteria list, `dependency-red-flags.json` is a named list of supply-chain risk heuristics, and `severity-rubric.md` is the shared decision ladder every one of the 14 agents uses to assign `critical`/`high`/`medium`/`low` consistently.

## Agents

| Agent | Category file | What it does |
|-------|----------------|--------------|
| `audit-vulnerabilities` | vulnerability | Security vulnerabilities: injection, auth, leakage, config, API/cloud/supply-chain specific risks. |
| `audit-bugs` | bug | Correctness bugs: null handling, edge cases, concurrency, numeric/locale bugs, mutation aliasing. |
| `audit-conflicts` | conflict | Naming, route/state/dependency/config/style conflicts, build & tooling & env conflicts. |
| `audit-flow` | flow | Traces workflows end-to-end, including cross-system and user-facing continuity breaks. |
| `audit-gaps` | gap | Missing/half-finished work, plus observability and operational gaps. |
| `audit-redundancy` | redundancy | Dead code, duplication, structural redundancy, build artifact bloat. |
| `audit-red-team` | attack-surface | Attacker's-eye view: identity/auth, business-logic abuse, recon surface (defensive only). |
| `audit-performance` | performance | N+1s, algorithmic complexity, blocking I/O, memory/resource waste, payload/frontend perf. |
| `audit-dependencies` | dependencies | Outdated versions, license risk, supply-chain red flags, unused/duplicate deps. |
| `audit-api-consistency` | api-consistency | Naming, response shape, status codes, pagination, versioning consistency across endpoints. |
| `audit-test-coverage` | test-coverage | Coverage gaps, shallow/misleading tests, flaky patterns, test quality. |
| `audit-docs` | docs | README/setup/API docs completeness and accuracy (stale docs that actively mislead). |
| `audit-accessibility` | accessibility | WCAG-style a11y checks — semantic structure, keyboard, screen reader, color/contrast (UI projects only). |
| `audit-infra` | infra | CI/CD pipeline, container, IaC, and deployment safety issues (only where such config exists). |

## Skills

| Skill | Triggers on | Runs |
|-------|-------------|------|
| `project-audit` | general audit requests ("audit this project", "how healthy is this codebase") | context-aware subset of all 14 agents + aggregation |
| `scan-vulnerabilities`, `scan-bugs`, `scan-conflicts`, `scan-flow`, `scan-gaps`, `scan-redundancy`, `red-team`, `scan-performance`, `scan-dependencies`, `scan-api-consistency`, `scan-test-coverage`, `scan-docs`, `scan-accessibility`, `scan-infra` | natural language naming that specific angle | exactly one matching agent, no aggregation |

## Command

| Command | What it does |
|---------|--------------|
| `/scan` | Full audit: context-aware subset of the 14 agents in parallel → one consolidated, deduplicated, severity-ranked report. |
| `/scan focus on X` | Same, but every dispatched agent focuses on the named area/flow. |
| `/scan baseline [label]` | Save current findings as a snapshot for later comparison. |
| `/scan compare` | Diff current findings against the last baseline (new / fixed / still-open). |
| `/scan history` | List saved snapshots. |

## Usage

```
audit this project
check for security issues
why is this slow
/scan
/scan focus on the payment flow
/scan baseline before-refactor
/scan compare
```

Best results come from an **editor/Claude Code session with your project open**, since every agent reads the whole codebase.

## Sample output

This is real output from `aggregate.mjs` against a tiny fixture (an Express route with a SQL-injection bug, a hardcoded credential caught by the entropy scanner, and a missing authorization check) — not a mocked-up example:

```
## Full Project Audit
### Summary
3 finding(s): 2 critical, 1 high, 0 medium, 0 low.

### Findings
| # | Category | Severity | Location | Issue | Fix |
|---|----------|----------|----------|-------|-----|
| 1 | Vulnerability | 🔴 critical | src/db.js:1 | Hardcoded high-entropy secret in source | Move to an environment variable or secrets manager; rotate this credential since it has been committed to source. |
| 2 | Vulnerability | 🔴 critical | src/orders.js:4 | SQL injection via req.params.id | Use a parameterized query: db.query('SELECT * FROM orders WHERE id = ?', [req.params.id], cb). |
| 3 | Attack Surface | 🟠 high | src/orders.js:3 | Order lookup has no authorization check _(also flagged as: Gap (audit-gaps))_ | Add a check that req.user.id matches the order's owner before returning it. |

### Top priority actions
1. [Vulnerability] Hardcoded high-entropy secret in source — src/db.js:1. Move to an environment variable or secrets manager; rotate this credential since it has been committed to source.
2. [Vulnerability] SQL injection via req.params.id — src/orders.js:4. Use a parameterized query: db.query('SELECT * FROM orders WHERE id = ?', [req.params.id], cb).
3. [Attack Surface] Order lookup has no authorization check — src/orders.js:3. Add a check that req.user.id matches the order's owner before returning it.
```

Note line 3: `audit-red-team` and `audit-gaps` both independently flagged the same missing-authorization spot — the aggregator deduplicated it to one row and noted the overlap instead of showing it twice.

## Findings & drift storage

Agents write to `<project>/.project-audit/findings/*.json` (one file per category, see `scripts/schema.md`). Drift snapshots go to `.project-audit/history.json`. Safe to gitignore, or commit it if you want audit history in version control.

## Running the tests

```
cd project-audit/scripts && node --test
```

8 tests, all behavioral (not just structural): real Shannon-entropy math on known secrets vs. placeholders, real cyclomatic-complexity scoring on a genuinely branchy function vs. a trivial one (and a check that control-flow keywords are never mistaken for function names), real duplicate-block merging across two files, plus the original map/aggregate/drift coverage.

## Notes

- Language/framework agnostic: `map-project.mjs` recognizes the stack; each agent produces concrete findings for that language.
- `audit-red-team` is defensive only: it statically examines your own project, never attacks a live system.
- `audit-accessibility` and `audit-infra` report "no applicable surface" rather than forcing findings when the project has no UI layer / no CI-CD config.
- Severity scale: 🔴 Critical, 🟠 High, 🟡 Medium, 🔵 Low, assigned against the shared rubric in `scripts/data/severity-rubric.md` — not gut feel. (`redundancy` uses severity as an impact scale, capped at High.)
- See `CHANGELOG.md` for what changed release to release.
