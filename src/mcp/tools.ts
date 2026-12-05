import { z } from 'zod';
import { ContextGraphService } from '../services/contextGraph.js';
import { evaluateShipReadiness, filterGapsBySeverity } from '../services/readiness.js';
import {
  buildDecisionGateRequest,
  dispatchDecisionGate,
  signDecisionGate,
} from '../bridge/decisionCard.js';
import { SeveritySchema } from '../types/context.js';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOL_DEFINITIONS: McpToolDefinition[] = [
  {
    name: 'get_issue_context_graph',
    description:
      'Retrieve linked Jira issue metadata, Confluence ADRs/specs, Bitbucket PR diffs, and Teamwork Graph edges.',
    inputSchema: {
      type: 'object',
      properties: {
        issueKey: { type: 'string', description: 'Jira issue key (e.g. ENG-142)' },
      },
      required: ['issueKey'],
      additionalProperties: false,
    },
  },
  {
    name: 'evaluate_ship_readiness',
    description:
      'Compute deterministic 0-100 ship-readiness score, verdict (READY/NEEDS_CONTEXT/BLOCKED), and concrete blockers.',
    inputSchema: {
      type: 'object',
      properties: {
        issueKey: { type: 'string', description: 'Jira issue key (e.g. ENG-142)' },
        minScore: { type: 'number', minimum: 0, maximum: 100, default: 75 },
      },
      required: ['issueKey'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_context_gaps',
    description:
      'List prioritized context gaps (missing specs, stale ADRs, untested blast radius, unresolved blockers).',
    inputSchema: {
      type: 'object',
      properties: {
        issueKey: { type: 'string', description: 'Jira issue key (e.g. ENG-142)' },
        minSeverity: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'critical'],
          default: 'low',
        },
      },
      required: ['issueKey'],
      additionalProperties: false,
    },
  },
  {
    name: 'request_human_decision_gate',
    description:
      'Create an HMAC-SHA256 signed Human Decision Gate for local-first sign-off (e.g. awdesk Decision Cards).',
    inputSchema: {
      type: 'object',
      properties: {
        issueKey: { type: 'string', description: 'Jira issue key (e.g. ENG-142)' },
        reason: { type: 'string', description: 'Why human approval is required' },
      },
      required: ['issueKey', 'reason'],
      additionalProperties: false,
    },
  },
];

const GetGraphArgs = z.object({ issueKey: z.string().min(2) }).strict();
const EvaluateArgs = z
  .object({
    issueKey: z.string().min(2),
    minScore: z.number().min(0).max(100).optional(),
  })
  .strict();
const ListGapsArgs = z
  .object({
    issueKey: z.string().min(2),
    minSeverity: SeveritySchema.optional(),
  })
  .strict();
const GateArgs = z
  .object({
    issueKey: z.string().min(2),
    reason: z.string().min(3),
  })
  .strict();

export interface McpRuntimeDeps {
  contextService: ContextGraphService;
  bridgeSecret?: string;
  bridgeWebhookUrl?: string;
  now?: () => Date;
}

export async function handleMcpToolCall(
  toolName: string,
  rawArgs: unknown,
  deps: McpRuntimeDeps,
): Promise<{ ok: boolean; tool: string; result?: unknown; error?: string }> {
  try {
    switch (toolName) {
      case 'get_issue_context_graph': {
        const { issueKey } = GetGraphArgs.parse(rawArgs);
        const graph = await deps.contextService.getIssueContextGraph(issueKey);
        return { ok: true, tool: toolName, result: graph };
      }
      case 'evaluate_ship_readiness': {
        const { issueKey, minScore } = EvaluateArgs.parse(rawArgs);
        const graph = await deps.contextService.getIssueContextGraph(issueKey);
        const report = evaluateShipReadiness(graph, { minScore, now: deps.now });
        return { ok: true, tool: toolName, result: report };
      }
      case 'list_context_gaps': {
        const { issueKey, minSeverity } = ListGapsArgs.parse(rawArgs);
        const graph = await deps.contextService.getIssueContextGraph(issueKey);
        const report = evaluateShipReadiness(graph, { now: deps.now });
        const gaps = filterGapsBySeverity(report.gaps, minSeverity ?? 'low');
        return {
          ok: true,
          tool: toolName,
          result: { issueKey: report.issueKey, total: gaps.length, gaps },
        };
      }
      case 'request_human_decision_gate': {
        const { issueKey, reason } = GateArgs.parse(rawArgs);
        const graph = await deps.contextService.getIssueContextGraph(issueKey);
        const report = evaluateShipReadiness(graph, { now: deps.now });
        const gateReq = buildDecisionGateRequest(report, reason, deps.now);
        const secret = deps.bridgeSecret ?? 'aithercontext-local-dev-secret-key';
        const envelope = signDecisionGate(gateReq, secret, deps.now);
        const dispatch = await dispatchDecisionGate(envelope, deps.bridgeWebhookUrl);
        return { ok: true, tool: toolName, result: dispatch };
      }
      default:
        return { ok: false, tool: toolName, error: `Unknown MCP tool: ${toolName}` };
    }
  } catch (err) {
    return {
      ok: false,
      tool: toolName,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
