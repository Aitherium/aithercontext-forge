import { ContextGraphService } from '../services/contextGraph.js';
import { evaluateShipReadiness } from '../services/readiness.js';
import {
  buildDecisionGateRequest,
  dispatchDecisionGate,
  signDecisionGate,
} from '../bridge/decisionCard.js';
import { IssueContextGraph, ShipReadinessReport } from '../types/context.js';

export interface LedgerPanelPayload {
  graph: IssueContextGraph;
  report: ShipReadinessReport;
}

export interface ResolverDeps {
  contextService: ContextGraphService;
  bridgeSecret?: string;
  bridgeWebhookUrl?: string;
  now?: () => Date;
}

/**
 * Forge UI resolver map powering the Jira Issue Panel
 * ("AitherContext — Ship Readiness & Context Ledger").
 */
export function createForgeResolvers(deps: ResolverDeps) {
  return {
    async loadShipReadinessLedger(req: {
      issueKey: string;
      minScore?: number;
    }): Promise<LedgerPanelPayload> {
      const graph = await deps.contextService.getIssueContextGraph(req.issueKey);
      const report = evaluateShipReadiness(graph, {
        minScore: req.minScore,
        now: deps.now,
      });
      return { graph, report };
    },

    async triggerDecisionGate(req: { issueKey: string; reason: string }) {
      const graph = await deps.contextService.getIssueContextGraph(req.issueKey);
      const report = evaluateShipReadiness(graph, { now: deps.now });
      const gateReq = buildDecisionGateRequest(report, req.reason, deps.now);
      const secret = deps.bridgeSecret ?? 'aithercontext-local-dev-secret-key';
      const envelope = signDecisionGate(gateReq, secret, deps.now);
      return dispatchDecisionGate(envelope, deps.bridgeWebhookUrl);
    },
  };
}

function createDefaultContextService(): ContextGraphService {
  return new ContextGraphService({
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
  });
}

const defaultResolvers = createForgeResolvers({
  contextService: createDefaultContextService(),
  bridgeSecret: process.env.AITHER_DECISION_SIGNING_SECRET,
  bridgeWebhookUrl: process.env.AITHER_DECISION_WEBHOOK_URL,
});

export async function handler(req: {
  call?: { functionKey?: string; payload?: Record<string, unknown> };
  issueKey?: string;
  reason?: string;
  minScore?: number;
}) {
  const fnKey = req?.call?.functionKey ?? 'loadShipReadinessLedger';
  const payload: Record<string, unknown> = req?.call?.payload ?? (req as Record<string, unknown>) ?? {};
  const issueKey = String(payload.issueKey ?? 'ENG-1');
  if (fnKey === 'triggerDecisionGate') {
    return defaultResolvers.triggerDecisionGate({
      issueKey,
      reason: String(payload.reason ?? 'Human sign-off requested from Jira issue panel'),
    });
  }
  return defaultResolvers.loadShipReadinessLedger({
    issueKey,
    minScore: typeof payload.minScore === 'number' ? payload.minScore : undefined,
  });
}
