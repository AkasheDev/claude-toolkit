---
name: scan-redundancy
description: Scans a project for dead code, duplication, and redundancy only (a single-angle scan, not a full audit). Trigger on - "scan for redundancy", "find dead code", "find duplicated code", "redundancy scan", "what can I clean up".
---

# Redundancy Scan (single angle)

Dispatch the `audit-redundancy` agent with the user's stated focus (whole codebase by default, or a named area). Wait for it to write `.project-audit/findings/redundancy.json`, then read that file and present its findings directly to the user as a report (impact-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
