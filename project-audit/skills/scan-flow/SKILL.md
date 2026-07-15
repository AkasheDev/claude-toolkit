---
name: scan-flow
description: Traces a project's workflows end-to-end for a single-angle scan (not a full audit). Trigger on - "trace the flow", "find where the flow breaks", "flow scan", "end-to-end flow check", "trace the checkout/login/payment flow".
---

# Flow-Break Scan (single angle)

Dispatch the `audit-flow` agent with the user's stated focus (whole codebase by default, or a named flow like "checkout"). Wait for it to write `.project-audit/findings/flow.json`, then read that file and present its findings directly to the user as a report (severity-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
