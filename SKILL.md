---
name: aithercontext
description: >-
  Query live Jira issues, Confluence ADRs/specs, Bitbucket PR diffs, and Atlassian
  Teamwork Graph context via the AitherContext Atlassian MCP server (rovo:mcp) before
  opening or merging a pull request.
---

# AitherContext — Pre-Merge Ship Readiness Skill

Use this skill whenever an engineering coding agent (Claude Code, Codex, Antigravity, or `awdk`)
is preparing to implement a feature, open a pull request, or merge a change linked to a Jira issue.

## Available MCP Tools (`rovo:mcp`)

1. **`get_issue_context_graph({ issueKey })`**
   - Returns the unified cross-product context graph: Jira issue metadata, linked Confluence ADRs/specs
     (including staleness age), Bitbucket PR diff stats & touched sensitive paths, and Teamwork Graph
     stakeholder/dependency edges.
2. **`evaluate_ship_readiness({ issueKey, minScore? })`**
   - Computes a deterministic `0–100` ship-readiness score, verdict (`READY`, `NEEDS_CONTEXT`, `BLOCKED`),
     weighted dimension breakdown, and concrete remediation steps.
3. **`list_context_gaps({ issueKey, minSeverity? })`**
   - Lists prioritized gaps: missing ADR/spec link, stale ADR (>90 days or predating breaking change),
     high blast-radius diff without test coverage, missing reviewer/owner attribution, or unresolved blockers.
4. **`request_human_decision_gate({ issueKey, reason, options?, bridgeUrl? })`**
   - Builds an HMAC-SHA256 signed Decision Card payload so sensitive merge/deploy approvals can be routed
     to a sovereign local-first approval surface (e.g., `awdesk`) without exposing source code to third-party clouds.

## Recommended Workflow

1. Call `get_issue_context_graph` with the active Jira key (e.g., `ENG-142`) before editing files.
2. After implementing changes and running local tests, call `evaluate_ship_readiness`.
3. If `verdict !== "READY"`, resolve each gap returned by `list_context_gaps` or call
   `request_human_decision_gate` for explicit human sign-off before merging.
