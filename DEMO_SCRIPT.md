# AitherContext — Codegeist 2026 Demo Script (< 4 minutes)

1. **0:00–0:35 — The Problem:** Software teams ship PRs whose linked Confluence ADRs are stale, acceptance criteria are missing, or high-blast-radius auth/billing diffs lack tests and owner sign-off.
2. **0:35–1:30 — Live Jira Ship Readiness & Context Ledger:** Open a risky Jira issue (`ENG-999`). Show the 0–100 deterministic score breakdown (Spec & ADR Coverage, Code & Test Safety, Review & CI Health, Teamwork Graph & Attribution) and concrete prioritized gaps.
3. **1:30–2:20 — Atlassian MCP (`rovo:mcp`) + Open `SKILL.md`:** Show an external coding agent loading `SKILL.md`, calling `get_issue_context_graph` and `evaluate_ship_readiness`, identifying the missing tests and unresolved Teamwork Graph blocker (`SEC-44`), and resolving them before merge.
4. **2:20–3:10 — AitherContext Steward (Rovo Agent) + Sovereign Decision Gate:** Ask AitherContext Steward in Rovo to evaluate ship readiness and trigger `request_human_decision_gate`, producing an HMAC-SHA256 signed Decision Card envelope (neutral `hold` default, zero source code leaked).
5. **3:10–3:45 — Re-evaluate (`100/100 READY`) & Wrap:** After tests pass and ADR is linked, score jumps to `100/100 READY`. MIT open-source, ready for Forge & Atlassian Marketplace.
