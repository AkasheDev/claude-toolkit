---
name: scan-infra
description: Audits infrastructure-as-code, CI/CD pipelines, and deployment configuration only (a single-angle scan, not a full audit). Trigger on - "check CI/CD", "audit the Dockerfile", "review our infra", "check the deploy pipeline", "audit terraform/k8s config".
---

# Infrastructure & CI/CD Scan (single angle)

Dispatch the `audit-infra` agent with the user's stated focus (whole project by default). Wait for it to write `.project-audit/findings/infra.json`, then read that file and present its findings directly to the user as a report (severity-sorted, confirmed vs. potential clearly marked) — no need to run the other 13 categories or the aggregator for a single-angle request.

If the project has no CI/CD or IaC config, the agent will report that explicitly rather than forcing findings.

If the user actually wants a full multi-angle audit ("audit this whole project", "how healthy is this codebase"), defer to the `project-audit` orchestrator skill instead of this one.
