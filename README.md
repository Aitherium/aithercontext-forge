# AitherContext — Ship Readiness & Context Ledger for Atlassian Forge + Rovo MCP

> **Codegeist 2026 Entry** · Standalone MIT Open-Source Project  
> **Primary Track:** Apps for Software Teams (*"Build with context. Ship with confidence."*)  
> **Bonus Tracks:** Best App with Atlassian MCP (`rovo:mcp` + `SKILL.md`) · Best Agents (`rovo:agent`/`rovo:action`/`rovo:skill`) · Best Teamwork Graph Integration · Best Marketplace Published App

AitherContext unifies **Jira issues**, **Confluence ADRs/specs**, **Bitbucket PR diffs**, and **Atlassian Teamwork Graph** edges into one deterministic **0–100 Ship Readiness & Context Ledger** — surfaced in Jira, via the **AitherContext Steward** Rovo agent, and to any external coding agent over **Atlassian MCP (`rovo:mcp`)** + portable `SKILL.md`.

When a pull request touches high-blast-radius paths (auth, billing, permissions, manifests, migrations) without tests or reviewer approval, AitherContext emits an **HMAC-SHA256 signed Human Decision Gate** that can route to a local-first approval surface (such as `awdesk` Decision Cards) without ever sending source code to third-party LLM clouds.

---

## Architecture

- **`manifest.yml`** — Declares `jira:issuePanel`, `rovo:agent` (`AitherContext Steward`), `rovo:action` (4 actions), `rovo:skill`, and `rovo:mcp` (`aithercontext-mcp-server`).
- **`SKILL.md`** — Portable open skill for Claude Code, Codex, Antigravity, and `awdk`.
- **`src/types/context.ts`** — Strict Zod + TypeScript domain schemas.
- **`src/services/contextGraph.ts`** — Testable `AtlassianProductAdapter` aggregating Jira, Confluence, Bitbucket, and Teamwork Graph edges.
- **`src/services/readiness.ts`** — Deterministic 4×25-point Ship Readiness analyzer (Spec & ADR Coverage, Code & Test Safety, Review & CI Health, Teamwork Graph & Attribution).
- **`src/mcp/tools.ts`** — Strict JSON-Schema `rovo:mcp` tool handlers (`get_issue_context_graph`, `evaluate_ship_readiness`, `list_context_gaps`, `request_human_decision_gate`).
- **`src/rovo/actions.ts`** — Rovo Assignable Agent action bindings.
- **`src/bridge/decisionCard.ts`** — HMAC-SHA256 signed Decision Card webhook bridge (metadata-only, zero source code transmitted).
- **`src/resolvers/index.ts` & `src/frontend/index.tsx`** — Forge UI resolvers and deterministic panel view model.

---

## Local Verification (Judge Quickstart)

```bash
npm install
npm run typecheck
npm test
```

## License

MIT — see [LICENSE](./LICENSE).
