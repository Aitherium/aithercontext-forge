---
name: aithercontext-ship-check
description: Cross-product Jira, Confluence, and Teamwork Graph ship-readiness verification skill.
---

# AitherContext Ship Readiness Check

Use `get-issue-context-graph` and `evaluate-ship-readiness` to produce a concise, evidence-backed merge readiness report with concrete file and ADR citations. When ship readiness is below threshold or high-risk changes lack approval, call `request-human-decision-gate` to emit an HMAC-SHA256 signed Decision Card.
