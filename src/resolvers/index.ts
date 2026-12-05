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
