import { describe, expect, it } from 'vitest';
import {
  AtlassianProductAdapter,
  ContextGraphService,
} from '../src/services/contextGraph.js';
import { evaluateShipReadiness, filterGapsBySeverity } from '../src/services/readiness.js';
import {
  buildDecisionGateRequest,
  dispatchDecisionGate,
  signDecisionGate,
  verifySignedDecisionGate,
} from '../src/bridge/decisionCard.js';
import { handleMcpToolCall, MCP_TOOL_DEFINITIONS } from '../src/mcp/tools.js';
import { createRovoActions } from '../src/rovo/actions.js';
import { createForgeResolvers } from '../src/resolvers/index.js';
import { buildPanelDisplayModel } from '../src/frontend/index.js';

const FIXED_NOW = () => new Date('2026-12-04T18:00:00.000Z');

function makeHealthyAdapter(): AtlassianProductAdapter {
  return {
    async fetchJiraIssue(issueKey) {
      return {
        key: issueKey,
        summary: 'Add rate limiter to public webhook endpoint',
        status: 'In Review',
        issueType: 'Story',
        priority: 'High',
        assignee: 'david@aitherium.com',
        reporter: 'pm@aitherium.com',
        labels: ['backend', 'security'],
        acceptanceCriteriaPresent: true,
        updatedAt: '2026-12-04T12:00:00.000Z',
      };
    },
    async fetchLinkedConfluenceDocs() {
      return [
        {
          pageId: 'adr-401',
          title: 'ADR-401: Webhook Rate-Limiting Strategy',
          url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/401',
          docType: 'adr',
          status: 'current',
          lastUpdatedAt: '2026-11-20T10:00:00.000Z',
          author: 'david@aitherium.com',
        },
      ];
    },
    async fetchLinkedPullRequests() {
      return [
        {
          prId: '88',
          repoSlug: 'edge-gateway',
          title: 'feat(ENG-142): token bucket webhook rate limiter',
          url: 'https://bitbucket.org/aitherium/edge-gateway/pull-requests/88',
          state: 'OPEN',
          author: 'david@aitherium.com',
          reviewersApproved: 2,
          reviewersTotal: 2,
          filesChanged: ['src/middleware/rateLimit.ts', 'src/routes/webhook.ts'],
          testFilesChanged: ['tests/rateLimit.test.ts'],
          linesAdded: 185,
          linesRemoved: 12,
          ciStatus: 'PASSED',
          updatedAt: '2026-12-04T16:00:00.000Z',
        },
      ];
    },
    async fetchTeamworkGraphEdges(issueKey) {
      return [
        {
          sourceId: issueKey,
          targetId: 'team-platform',
          relation: 'OWNED_BY_TEAM',
          targetType: 'team',
          targetLabel: 'Platform Engineering',
          resolved: true,
        },
      ];
    },
  };
}

function makeRiskyAdapter(): AtlassianProductAdapter {
  return {
    async fetchJiraIssue(issueKey) {
      return {
        key: issueKey,
        summary: 'Refactor OAuth token validator & billing middleware',
        status: 'In Progress',
        issueType: 'Story',
        priority: 'Critical',
        assignee: null,
        reporter: 'pm@aitherium.com',
        labels: ['auth', 'billing'],
        acceptanceCriteriaPresent: false,
        updatedAt: '2026-12-04T12:00:00.000Z',
      };
    },
    async fetchLinkedConfluenceDocs() {
      return [
        {
          pageId: 'adr-102',
          title: 'ADR-102: Legacy Auth Flow',
          url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/102',
          docType: 'adr',
          status: 'deprecated',
          lastUpdatedAt: '2025-02-01T10:00:00.000Z',
          author: 'former@aitherium.com',
        },
      ];
    },
    async fetchLinkedPullRequests() {
      return [
        {
          prId: '99',
          repoSlug: 'core-auth',
          title: 'refactor(ENG-999): rewrite auth & billing middleware',
          url: 'https://bitbucket.org/aitherium/core-auth/pull-requests/99',
          state: 'OPEN',
          author: 'dev@aitherium.com',
          reviewersApproved: 0,
          reviewersTotal: 2,
          filesChanged: ['src/auth/verify.ts', 'src/billing/charge.ts', 'manifest.yml'],
          testFilesChanged: [],
          linesAdded: 520,
          linesRemoved: 140,
          ciStatus: 'FAILED',
          updatedAt: '2026-12-04T17:00:00.000Z',
        },
      ];
    },
    async fetchTeamworkGraphEdges(issueKey) {
      return [
        {
          sourceId: issueKey,
          targetId: 'SEC-44',
          relation: 'IS_BLOCKED_BY',
          targetType: 'issue',
          targetLabel: 'Security audit of key rotation',
          resolved: false,
        },
      ];
    },
  };
}

describe('AitherContext — Codegeist 2026 Engine', () => {
  it('scores a fully documented, tested, reviewed, CI-green issue as 100/100 READY', async () => {
    const service = new ContextGraphService(makeHealthyAdapter(), { now: FIXED_NOW });
    const graph = await service.getIssueContextGraph('eng-142');
    expect(graph.issue.key).toBe('ENG-142');
    // Synthesized DOCUMENTED_BY + IMPLEMENTED_BY + OWNED_BY_TEAM
    expect(graph.teamworkEdges.length).toBe(3);

    const report = evaluateShipReadiness(graph, { now: FIXED_NOW });
    expect(report.score).toBe(100);
    expect(report.verdict).toBe('READY');
    expect(report.gaps).toHaveLength(0);
    expect(report.requiresHumanGate).toBe(false);
  });

  it('blocks a high-blast-radius, untested, failing-CI, unattributed PR with prioritized gaps', async () => {
    const service = new ContextGraphService(makeRiskyAdapter(), { now: FIXED_NOW });
    const graph = await service.getIssueContextGraph('ENG-999');
    const report = evaluateShipReadiness(graph, { now: FIXED_NOW });

    expect(report.verdict).toBe('BLOCKED');
    expect(report.score).toBeLessThan(30);
    expect(report.requiresHumanGate).toBe(true);
    expect(report.blastRadiusPaths).toEqual([
      'manifest.yml',
      'src/auth/verify.ts',
      'src/billing/charge.ts',
    ]);

    const critical = filterGapsBySeverity(report.gaps, 'critical');
    expect(critical.map((g) => g.code)).toEqual(
      expect.arrayContaining([
        'HIGH_BLAST_RADIUS_UNTESTED',
        'SENSITIVE_PATH_UNREVIEWED',
        'CI_NOT_GREEN',
        'UNRESOLVED_BLOCKER_EDGE',
      ]),
    );
  });

  it('rejects invalid Jira issue keys cleanly', async () => {
    const service = new ContextGraphService(makeHealthyAdapter(), { now: FIXED_NOW });
    await expect(service.getIssueContextGraph('not-valid')).rejects.toThrow(/Invalid Jira issue key/);
  });

  it('signs and verifies sovereign Decision Card bridge envelopes and detects tampering', async () => {
    const service = new ContextGraphService(makeRiskyAdapter(), { now: FIXED_NOW });
    const graph = await service.getIssueContextGraph('ENG-999');
    const report = evaluateShipReadiness(graph, { now: FIXED_NOW });
    const req = buildDecisionGateRequest(report, 'Sensitive auth + billing rewrite needs sign-off', FIXED_NOW);
    expect(req.defaultOption).toBe('hold');

    const secret = 'test-sovereign-bridge-secret-32chars';
    const envelope = signDecisionGate(req, secret, FIXED_NOW);
    expect(verifySignedDecisionGate(envelope, secret)).toBe(true);

    // Tampering with score invalidates signature
    const tampered = { ...envelope, payload: { ...envelope.payload, score: 100 } };
    expect(verifySignedDecisionGate(tampered, secret)).toBe(false);

    // Webhook dispatch forwards HMAC header without leaking source code
    let capturedHeaders: Record<string, string> = {};
    const dispatch = await dispatchDecisionGate(
      envelope,
      'http://127.0.0.1:47931/gates/incoming',
      (async (_url: unknown, init?: RequestInit) => {
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch,
    );
    expect(dispatch.delivered).toBe(true);
    expect(capturedHeaders['X-AitherContext-Signature']).toBe(`sha256=${envelope.signature}`);
  });

  it('dispatches all 4 rovo:mcp tools, Rovo Steward actions, Forge resolvers & UI model', async () => {
    expect(MCP_TOOL_DEFINITIONS.map((t) => t.name)).toEqual([
      'get_issue_context_graph',
      'evaluate_ship_readiness',
      'list_context_gaps',
      'request_human_decision_gate',
    ]);

    const deps = {
      contextService: new ContextGraphService(makeRiskyAdapter(), { now: FIXED_NOW }),
      bridgeSecret: 'sovereign-mcp-secret-key-123456',
      now: FIXED_NOW,
    };

    const mcpEval = await handleMcpToolCall(
      'evaluate_ship_readiness',
      { issueKey: 'ENG-999' },
      deps,
    );
    expect(mcpEval.ok).toBe(true);

    const mcpUnknown = await handleMcpToolCall('nonexistent_tool', {}, deps);
    expect(mcpUnknown.ok).toBe(false);

    const rovo = createRovoActions(deps);
    const rovoRes = await rovo.evaluateShipReadinessAction({ issueKey: 'ENG-999' });
    expect(rovoRes.ok).toBe(true);
    expect(rovoRes.summary).toContain('ENG-999');
    expect(rovoRes.summary).toContain('BLOCKED');

    const resolvers = createForgeResolvers(deps);
    const ledger = await resolvers.loadShipReadinessLedger({ issueKey: 'ENG-999' });
    const ui = buildPanelDisplayModel(ledger);
    expect(ui.verdictBadge.text).toBe('BLOCKED');
    expect(ui.verdictBadge.tone).toBe('danger');
    expect(ui.showHumanGateButton).toBe(true);
    expect(ui.blastRadiusCount).toBe(3);
  });
});
