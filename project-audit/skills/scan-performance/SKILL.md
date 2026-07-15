---
name: scan-performance
description: Scans a project for performance issues only (a single-angle scan, not a full audit). Trigger on - "scan for performance issues", "why is this slow", "performance audit", "find N+1 queries", "check for bottlenecks".
---

# Performance Scan (single angle)

Dispatch the `audit-performance` agent with the user's stated focus (whole codebase by default, or a named hot path). Wait for it to write `.project-audit/findings/performance.json`, then read that file and present its findings directly to the user as a report (severity-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
