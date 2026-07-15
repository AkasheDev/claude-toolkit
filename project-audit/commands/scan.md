---
description: Full project audit — dispatches the relevant specialist agents (out of 14) in parallel, merges their findings into one prioritized report, and can track drift over time.
---

The user wants to audit this project. Optional args:

$ARGUMENTS

## Subcommands

Look at $ARGUMENTS. If it starts with one of these words, run that mode; otherwise run a **full scan** (the default).

- `baseline [label]` — save the current findings as a snapshot for later comparison.
- `compare` — diff current findings against the last saved baseline (new / fixed / still-open).
- `history` — list saved snapshots.

Anything else (empty, or free text like "focus on the payment flow") = a full scan, using the text as a focus passed to every dispatched agent.

## Full scan

1. **Map the project once**:
   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/map-project.mjs" . --json
   ```

2. **Decide which of the 14 agents apply**, based on the map output — don't force a category with no real surface in this project:

   | Agent | Category file | Skip when |
   |-------|----------------|-----------|
   | `audit-vulnerabilities` | vulnerability.json | never skip |
   | `audit-bugs` | bug.json | never skip |
   | `audit-conflicts` | conflict.json | never skip |
   | `audit-flow` | flow.json | never skip |
   | `audit-gaps` | gap.json | never skip |
   | `audit-redundancy` | redundancy.json | never skip |
   | `audit-red-team` | attack-surface.json | never skip |
   | `audit-performance` | performance.json | never skip |
   | `audit-dependencies` | dependencies.json | no dependency manifest detected |
   | `audit-api-consistency` | api-consistency.json | no endpoints/routes/resolvers found |
   | `audit-test-coverage` | test-coverage.json | (still run — reports "no tests" as a gap if none exist) |
   | `audit-docs` | docs.json | never skip |
   | `audit-accessibility` | accessibility.json | no UI/frontend layer detected |
   | `audit-infra` | infra.json | no CI/CD or IaC/container config found |

3. **Dispatch the selected agents in parallel** (single message, multiple Task/Agent calls), each scoped to the same target (the whole codebase, or the focus named in $ARGUMENTS — pass it to every agent). Each agent writes its own `.project-audit/findings/<category>.json` per the schema.

4. **Aggregate** once every dispatched agent has returned:
   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/aggregate.mjs" .
   ```
   This merges, deduplicates by file:line, sorts by severity, and prints the consolidated markdown report.

5. Before presenting the report, state which agents you ran and which you skipped, and why (one line, e.g. "Skipped audit-accessibility (no UI layer) and audit-infra (no CI/CD config)").

6. If any dispatched agent failed to write its file, say so explicitly rather than silently omitting that category (the aggregator's warnings will help).

7. Offer to save a baseline (`/scan baseline`) so future scans can show drift.

## baseline / compare / history

Run the drift script directly and present its output:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/drift.mjs" baseline . --label "<label>"
node "${CLAUDE_PLUGIN_ROOT}/scripts/drift.mjs" compare .
node "${CLAUDE_PLUGIN_ROOT}/scripts/drift.mjs" history .
```

`compare` and `history` read whatever is currently in `.project-audit/findings/`, so for an up-to-date `compare` the user should run a full scan first, then `/scan compare`.

## Notes

- All scripts are zero-dependency Node and run on the Node that ships with Claude Code — nothing to install.
- `.project-audit/` holds findings + history; it's safe to gitignore or to commit if you want audit history in version control.
- For a single-angle scan (just vulnerabilities, just performance, etc.) the matching `scan-*`/`red-team` skill is faster — it dispatches one agent and skips the aggregation step. Use `/scan` when you want the full picture.
