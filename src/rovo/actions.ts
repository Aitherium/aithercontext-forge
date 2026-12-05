import { handleMcpToolCall, McpRuntimeDeps } from '../mcp/tools.js';

export interface RovoActionResponse {
  ok: boolean;
  summary: string;
  data?: unknown;
  error?: string;
}

/**
 * Rovo Assignable Agent ("AitherContext Steward") action handlers.
 * Delegates to the same strict schema-validated engine as the rovo:mcp server
 * so Forge UI, Rovo chat, and external coding agents always agree.
 */
export function createRovoActions(deps: McpRuntimeDeps) {
  return {
    async getIssueContextGraphAction(payload: { issueKey: string }): Promise<RovoActionResponse> {
      const res = await handleMcpToolCall('get_issue_context_graph', payload, deps);
      if (!res.ok) return { ok: false, summary: res.error ?? 'Failed to fetch context graph', error: res.error };
      return {
        ok: true,
        summary: `Loaded cross-product context graph for ${payload.issueKey}.`,
        data: res.result,
      };
    },

    async evaluateShipReadinessAction(payload: {
      issueKey: string;
      minScore?: number;
    }): Promise<RovoActionResponse> {
      const res = await handleMcpToolCall('evaluate_ship_readiness', payload, deps);
      if (!res.ok) return { ok: false, summary: res.error ?? 'Failed to evaluate readiness', error: res.error };
      const report = res.result as { issueKey: string; score: number; verdict: string; gaps: unknown[] };
      return {
        ok: true,
        summary: `${report.issueKey}: ${report.score}/100 (${report.verdict}) with ${report.gaps.length} gap(s).`,
        data: report,
      };
    },

    async listContextGapsAction(payload: {
      issueKey: string;
      minSeverity?: 'low' | 'medium' | 'high' | 'critical';
    }): Promise<RovoActionResponse> {
      const res = await handleMcpToolCall('list_context_gaps', payload, deps);
      if (!res.ok) return { ok: false, summary: res.error ?? 'Failed to list gaps', error: res.error };
      const data = res.result as { issueKey: string; total: number };
      return {
        ok: true,
        summary: `Found ${data.total} context gap(s) for ${data.issueKey}.`,
        data,
      };
    },

    async requestHumanDecisionGateAction(payload: {
      issueKey: string;
      reason: string;
    }): Promise<RovoActionResponse> {
      const res = await handleMcpToolCall('request_human_decision_gate', payload, deps);
      if (!res.ok) return { ok: false, summary: res.error ?? 'Failed to create decision gate', error: res.error };
      const data = res.result as { gateId: string; delivered: boolean };
      return {
        ok: true,
        summary: `Signed decision gate ${data.gateId} created for ${payload.issueKey} (delivered=${data.delivered}).`,
        data,
      };
    },
  };
}

import { ContextGraphService } from '../services/contextGraph.js';

const defaultRovoActions = createRovoActions({
  contextService: new ContextGraphService({
    async fetchJiraIssue(issueKey: string) {
      return {
        key: issueKey,
        summary: `Ship readiness check for ${issueKey}`,
        status: 'In Review',
        issueType: 'Story',
        priority: 'High',
        assignee: null,
        reporter: null,
        labels: ['aithercontext'],
        acceptanceCriteriaPresent: true,
        updatedAt: new Date().toISOString(),
      };
    },
    async fetchLinkedConfluenceDocs() {
      return [];
    },
    async fetchLinkedPullRequests() {
      return [];
    },
    async fetchTeamworkGraphEdges() {
      return [];
    },
  }),
  bridgeSecret: process.env.AITHER_DECISION_SIGNING_SECRET,
  bridgeWebhookUrl: process.env.AITHER_DECISION_WEBHOOK_URL,
});

export const getIssueContextGraphAction = defaultRovoActions.getIssueContextGraphAction;
export const evaluateShipReadinessAction = defaultRovoActions.evaluateShipReadinessAction;
export const listContextGapsAction = defaultRovoActions.listContextGapsAction;
export const requestHumanDecisionGateAction = defaultRovoActions.requestHumanDecisionGateAction;
