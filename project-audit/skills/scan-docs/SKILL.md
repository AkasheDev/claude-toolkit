---
name: scan-docs
description: Audits documentation completeness and accuracy only (a single-angle scan, not a full audit). Trigger on - "check the docs", "audit documentation", "is the README complete", "find stale comments/docs".
---

# Documentation Scan (single angle)

Dispatch the `audit-docs` agent with the user's stated focus (whole project by default). Wait for it to write `.project-audit/findings/docs.json`, then read that file and present its findings directly to the user as a report (severity-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
