---
name: scan-accessibility
description: Audits frontend/UI code for accessibility (a11y) issues only (a single-angle scan, not a full audit). Trigger on - "check accessibility", "a11y scan", "is this WCAG compliant", "audit for screen reader/keyboard support".
---

# Accessibility Scan (single angle)

Dispatch the `audit-accessibility` agent with the user's stated focus (whole UI by default). Wait for it to write `.project-audit/findings/accessibility.json`, then read that file and present its findings directly to the user as a report (severity-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

If the project has no UI layer, the agent will report that explicitly rather than forcing findings.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
