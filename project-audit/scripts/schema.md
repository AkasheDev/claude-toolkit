# project-audit findings schema

Every audit agent writes its results to a single JSON file at:

```
<project-root>/.project-audit/findings/<category>.json
```

where `<category>` is one of the 14: `vulnerability`, `bug`, `conflict`, `flow`, `gap`, `redundancy`, `attack-surface`, `performance`, `dependencies`, `api-consistency`, `test-coverage`, `docs`, `accessibility`, `infra`.

## File shape

```json
{
  "category": "vulnerability",
  "agent": "audit-vulnerabilities",
  "generatedAt": "2026-07-15T12:00:00Z",
  "scope": "whole codebase",
  "findings": [
    {
      "severity": "critical",
      "file": "src/api/user.js",
      "line": 42,
      "title": "SQL injection in user lookup",
      "detail": "req.query.id is concatenated directly into the SQL string.",
      "fix": "Use a parameterized query: db.query('... WHERE id = ?', [id]).",
      "confidence": "confirmed",
      "meta": { "cwe": "CWE-89" }
    }
  ]
}
```

## Field reference

| Field | Required | Values / notes |
|-------|----------|----------------|
| `category` | yes | one of the 14 category slugs above |
| `agent` | yes | the agent name that produced the file |
| `generatedAt` | yes | ISO-8601 timestamp |
| `scope` | no | free-text description of what was covered |
| `findings[]` | yes | array (may be empty) |
| `findings[].severity` | yes | `critical` \| `high` \| `medium` \| `low` |
| `findings[].file` | yes | project-relative path |
| `findings[].line` | no | 1-based line number, or omit if not line-specific |
| `findings[].title` | yes | one-line summary |
| `findings[].detail` | yes | why it matters / when it breaks |
| `findings[].fix` | yes | concrete remediation |
| `findings[].confidence` | yes | `confirmed` \| `potential` |
| `findings[].meta` | no | free-form object (e.g. cwe, both sides of a conflict) |

## Rules for agents

- Write valid JSON only. If you have no findings, still write the file with `"findings": []`.
- Never invent a `file`/`line`; it must be something you actually read.
- One file per agent; do not append to another agent's file.
- The `redundancy` category uses `severity` as an impact scale (`high`/`medium`/`low`, never `critical`).
- The `accessibility` and `infra` agents may legitimately find nothing to do (no UI layer / no CI-CD config) — in that case they write `"findings": []` with a `scope` note explaining why, rather than forcing findings.
- **Every agent** assigns `severity` against the shared rubric in `data/severity-rubric.md`, not by gut feel — this is what keeps a `critical` from one agent comparable to a `critical` from another when `/scan` merges and sorts them together.

## Bundled reference data (`scripts/data/`)

Agents don't just reason from their own prose — several look things up in bundled reference files so findings cite something concrete instead of a vague label:

| File | Used by | What it provides |
|------|---------|-------------------|
| `severity-rubric.md` | every agent | the shared critical/high/medium/low decision ladder |
| `cwe-taxonomy.json` | `audit-vulnerabilities`, `audit-red-team` | pattern → real CWE ID + OWASP 2021 category + typical severity |
| `wcag-criteria.json` | `audit-accessibility` | the actual WCAG 2.2 success criteria (id, name, level, check) |
| `dependency-red-flags.json` | `audit-dependencies` | named supply-chain risk heuristics (id, risk, check, why) |

## Analysis scripts beyond mapping

Three scripts do real computation, not just filesystem bookkeeping — agents should run them and read the actual numbers rather than eyeballing:

| Script | Used by | Real algorithm |
|--------|---------|-----------------|
| `secret-scanner.mjs` | `audit-vulnerabilities` | Shannon entropy on candidate string literals + known secret-format regexes, to separate real high-entropy secrets from low-entropy placeholders |
| `complexity.mjs` | `audit-performance` | McCabe-style cyclomatic complexity per function (1 + branch count), plus line-count, flagged at a configurable threshold |
| `duplicate-code.mjs` | `audit-redundancy` | sliding-window line-hashing (like jscpd/PMD-CPD) that finds structurally identical blocks across 2+ locations |

The `aggregate.mjs` script reads every file in `.project-audit/findings/`, validates it against this schema, merges + deduplicates by `file:line`, and prints one prioritized report.
