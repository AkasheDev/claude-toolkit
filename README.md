# claude-toolkit

Claude Code / Cowork plugin marketplace published by AkaShe.

## Installation

Inside Claude Code (VS Code or terminal):

```
/plugin marketplace add <your-github-username>/claude-toolkit
/plugin install project-audit@claude-toolkit
/plugin install site-builder@claude-toolkit
```

> Replace `<your-github-username>` with the GitHub account you push this repo to (e.g. `AkaShe/claude-toolkit`).

## Plugins

### project-audit

14 specialist subagents backed by zero-dependency Node scripts, a context-aware orchestrator skill, 14 auto-triggering single-purpose skills, and `/scan` for the manual full-audit entry point — with drift tracking across runs:

- Just describe what you want ("audit this project", "check for security issues", "why is this slow") and the right skill triggers automatically
- `/scan` — maps the project, dispatches the relevant agents in parallel, aggregates findings into one deduplicated report
- `/scan baseline` · `/scan compare` · `/scan history` — track new/fixed/open findings over time
- Agents: `audit-vulnerabilities`, `audit-bugs`, `audit-conflicts`, `audit-flow`, `audit-gaps`, `audit-redundancy`, `audit-red-team`, `audit-performance`, `audit-dependencies`, `audit-api-consistency`, `audit-test-coverage`, `audit-docs`, `audit-accessibility`, `audit-infra`

### site-builder

Command and design skills for building single-file (`index.html`), non-generic websites:

- `/build-site <brief>` — produces a context-specific, unique website (page content is written in Turkish by design)
- `frontend-design` skill — general guidance for distinctive visual design decisions (auto-invoked by any skill/command writing frontend code)
- `ultrathink` skill — deep, multi-dimensional frontend/design analysis when "ULTRATHINK" is triggered
