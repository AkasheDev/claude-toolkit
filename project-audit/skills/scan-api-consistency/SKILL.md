---
name: scan-api-consistency
description: Audits API design consistency across endpoints only (a single-angle scan, not a full audit). Trigger on - "check API consistency", "is my API consistent", "audit endpoint naming", "check response shapes across endpoints".
---

# API Consistency Scan (single angle)

Dispatch the `audit-api-consistency` agent with the user's stated focus (whole API by default). Wait for it to write `.project-audit/findings/api-consistency.json`, then read that file and present its findings directly to the user as a report (severity-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
