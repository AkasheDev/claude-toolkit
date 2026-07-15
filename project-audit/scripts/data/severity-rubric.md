# Severity rubric

Shared decision rubric so all 14 agents assign `critical`/`high`/`medium`/`low` consistently instead of each agent inventing its own bar. When in doubt, use the highest severity whose conditions are ALL met.

## Critical
All of:
- Exploitable or triggerable **without authentication**, or by any authenticated user against any other user's data.
- Impact is one of: remote code execution, full data exfiltration, full account takeover, complete data loss/corruption, or a live outage.
- No mitigating control already in place (e.g. WAF, network isolation) that the code itself doesn't already show.

Examples: unauthenticated SQL injection, hardcoded production database credentials, an admin endpoint with no auth check.

## High
Any of:
- Exploitable only by an **authenticated** user, but against data/actions that aren't theirs (IDOR, privilege escalation).
- A correctness bug that corrupts or loses user-visible data in a common (not edge-case) path.
- A flow break that blocks a core user journey (checkout, login, primary CRUD) for a common input.
- A performance issue that degrades badly at realistic current-scale data volumes (not hypothetical future scale).

Examples: missing ownership check on "delete my order" that also deletes others' orders, an N+1 query on a list endpoint already serving thousands of rows.

## Medium
Any of:
- Requires an uncommon precondition (a specific edge case, a race window, a rare input) to trigger.
- Degrades UX or maintainability but doesn't lose data or block a core journey.
- A missing safeguard (rate limiting, security header, input validation) that raises risk without being independently exploitable on its own.

Examples: missing rate limiting on a non-auth endpoint, a duplicated validation block across three files, a stale doc describing an old API shape.

## Low
Any of:
- Cosmetic, stylistic, or a best-practice deviation with no concrete negative scenario attached.
- Only matters at a scale or condition far beyond the project's actual/foreseeable usage.
- Redundancy/cleanup with zero behavioral risk.

Examples: an unused import, a missing docstring on an internal helper, a slightly inconsistent field name with no consumer confusion reported.

## Rules for every agent
- Every finding's severity must be justifiable by pointing at which rule above it matches — don't assign severity by gut feel.
- `redundancy` findings use this same ladder but capped at `high` (dead code is never `critical` on its own — if removing it would break something live, that's a `bug` or `conflict` finding instead, not `redundancy`).
- When two conditions from different levels both technically apply, use the **higher** one.
- `confidence: "potential"` is orthogonal to severity — a finding can be `critical` + `potential` (e.g. "this looks like an unauthenticated RCE but I couldn't fully confirm the input reaches the sink").
