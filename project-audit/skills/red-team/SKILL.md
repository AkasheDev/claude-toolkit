---
name: red-team
description: Tests a project from an attacker's perspective for a single-angle scan (not a full audit). Defensive only. Trigger on - "red team this", "run an attack test", "look at this like a pentest", "harden security", "where could this be attacked".
---

# Red Team Scan (single angle)

Dispatch the `audit-red-team` agent with the user's stated focus (whole codebase by default, or a named area like "login and admin endpoints"). Wait for it to write `.project-audit/findings/attack-surface.json`, then read that file and present its findings directly to the user as a report (risk-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

This skill is defensive only: it never runs a real exploit or touches a live system, it statically examines the user's own code.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
