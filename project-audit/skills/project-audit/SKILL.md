---
name: project-audit
description: Orchestrates a full project audit by analyzing project context, selecting the relevant specialist agents out of 14 available categories, dispatching them in parallel, and merging their findings into one prioritized report. Trigger on general audit requests - "audit this project", "review this codebase", "how healthy is this project", "give me a full report on this code", "check this project for issues" - as opposed to a single narrow angle (use the specific scan-* skill for that).
---

# Project Audit Orchestrator

This is the entry point for a full, multi-angle audit. Your job: figure out which of the 14 specialist categories actually apply to this project, dispatch those agents in parallel, and merge their output into one report. Don't run agents whose category doesn't exist in this project — that just produces empty noise.

## Step 1 — map the project

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/map-project.mjs" . --json
```

Use the output (languages, frameworks, manifests, entry points) to decide scope.

## Step 2 — decide which agents apply

All 14 categories, and when to include them:

| Agent | Always run? | Skip when |
|-------|-------------|-----------|
| `audit-vulnerabilities` | yes | never skip |
| `audit-bugs` | yes | never skip |
| `audit-conflicts` | yes | never skip |
| `audit-flow` | yes | never skip |
| `audit-gaps` | yes | never skip |
| `audit-redundancy` | yes | never skip |
| `audit-red-team` | yes | never skip |
| `audit-performance` | yes | never skip |
| `audit-dependencies` | conditional | no dependency manifest was detected at all |
| `audit-api-consistency` | conditional | no endpoints/routes/resolvers found (e.g. a pure library or CLI with no API surface) |
| `audit-test-coverage` | conditional | there is no test directory/framework anywhere AND the user didn't ask about tests (still worth running once to report "zero test coverage" as a gap, but keep it low-noise) |
| `audit-docs` | yes | never skip |
| `audit-accessibility` | conditional | no UI/frontend layer detected (pure backend/API/CLI/library) |
| `audit-infra` | conditional | no CI/CD config or IaC/container files found anywhere |

If the user's request narrows the focus (e.g. "audit the payment flow", "just check security"), only dispatch the agents relevant to that focus instead of all applicable ones — say explicitly which agents you're running and why.

## Step 3 — dispatch in parallel

Send a single message with one Task/Agent call per selected agent, each given the same focus (whole codebase, or the user's named focus). Each agent writes its own `.project-audit/findings/<category>.json`.

## Step 4 — aggregate

Once every dispatched agent has returned:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/aggregate.mjs" .
```

Present that merged report to the user as-is (it's already deduplicated and severity-sorted). Before the report, add one line naming which agents you ran and which you skipped, and why (e.g. "Skipped audit-accessibility — no UI layer detected").

## Step 5 — offer drift tracking

After presenting the report, offer to save a baseline (`node "${CLAUDE_PLUGIN_ROOT}/scripts/drift.mjs" baseline .`) so a future audit can show what changed.

## Rules

- Don't force a category that doesn't apply — an empty/forced accessibility report on a CLI tool is noise, not signal.
- Always say which agents ran and which were skipped, with a one-line reason.
- If the user only wants one specific angle (e.g. "just check for vulnerabilities"), don't use this orchestrator — the single-purpose `scan-vulnerabilities`-style skill handles that directly with one agent, no aggregation step needed.
- Never fabricate a finding; everything must come from an actual agent's JSON output.
