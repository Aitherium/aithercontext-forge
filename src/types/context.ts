import { z } from 'zod';

export const SeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);
export type Severity = z.infer<typeof SeveritySchema>;

export const VerdictSchema = z.enum(['READY', 'NEEDS_CONTEXT', 'BLOCKED']);
export type ReadinessVerdict = z.infer<typeof VerdictSchema>;

export const JiraIssueSummarySchema = z.object({
  key: z.string().min(2),
  summary: z.string().min(1),
  status: z.string().min(1),
  issueType: z.string().default('Task'),
  priority: z.string().default('Medium'),
  assignee: z.string().nullable().default(null),
  reporter: z.string().nullable().default(null),
  labels: z.array(z.string()).default([]),
  acceptanceCriteriaPresent: z.boolean().default(false),
  updatedAt: z.string(),
});
export type JiraIssueSummary = z.infer<typeof JiraIssueSummarySchema>;

export const ConfluenceAdrLinkSchema = z.object({
  pageId: z.string().min(1),
  title: z.string().min(1),
  url: z.string().url(),
  docType: z.enum(['adr', 'spec', 'runbook', 'rfc', 'other']).default('spec'),
  status: z.enum(['current', 'draft', 'deprecated', 'superseded']).default('current'),
  lastUpdatedAt: z.string(),
  author: z.string().nullable().default(null),
});
export type ConfluenceAdrLink = z.infer<typeof ConfluenceAdrLinkSchema>;

export const BitbucketPrDiffSummarySchema = z.object({
  prId: z.string().min(1),
  repoSlug: z.string().min(1),
  title: z.string().min(1),
  url: z.string().url(),
  state: z.enum(['OPEN', 'MERGED', 'DECLINED', 'DRAFT']).default('OPEN'),
  author: z.string().min(1),
  reviewersApproved: z.number().int().min(0).default(0),
  reviewersTotal: z.number().int().min(0).default(0),
  filesChanged: z.array(z.string()).default([]),
  testFilesChanged: z.array(z.string()).default([]),
  linesAdded: z.number().int().min(0).default(0),
  linesRemoved: z.number().int().min(0).default(0),
  ciStatus: z.enum(['PASSED', 'FAILED', 'RUNNING', 'UNKNOWN']).default('UNKNOWN'),
  updatedAt: z.string(),
});
export type BitbucketPrDiffSummary = z.infer<typeof BitbucketPrDiffSummarySchema>;

export const TeamworkGraphEdgeSchema = z.object({
  sourceId: z.string().min(1),
  targetId: z.string().min(1),
  relation: z.enum([
    'BLOCKS',
    'IS_BLOCKED_BY',
    'RELATES_TO',
    'OWNED_BY_TEAM',
    'IMPACTS_SERVICE',
    'DOCUMENTED_BY',
    'IMPLEMENTED_BY',
  ]),
  targetType: z.enum(['issue', 'page', 'pull_request', 'service', 'team', 'user']),
  targetLabel: z.string().min(1),
  resolved: z.boolean().default(true),
});
export type TeamworkGraphEdge = z.infer<typeof TeamworkGraphEdgeSchema>;

export const IssueContextGraphSchema = z.object({
  issue: JiraIssueSummarySchema,
  confluenceDocs: z.array(ConfluenceAdrLinkSchema).default([]),
  pullRequests: z.array(BitbucketPrDiffSummarySchema).default([]),
  teamworkEdges: z.array(TeamworkGraphEdgeSchema).default([]),
  fetchedAt: z.string(),
});
export type IssueContextGraph = z.infer<typeof IssueContextGraphSchema>;

export const ContextGapSchema = z.object({
  id: z.string().min(1),
  code: z.enum([
    'MISSING_SPEC_OR_ADR',
    'STALE_ADR_ASSUMPTION',
    'MISSING_ACCEPTANCE_CRITERIA',
    'HIGH_BLAST_RADIUS_UNTESTED',
    'SENSITIVE_PATH_UNREVIEWED',
    'CI_NOT_GREEN',
    'UNRESOLVED_BLOCKER_EDGE',
    'MISSING_ATTRIBUTION',
  ]),
  severity: SeveritySchema,
  title: z.string().min(1),
  detail: z.string().min(1),
  remediation: z.string().min(1),
  evidence: z.array(z.string()).default([]),
});
export type ContextGap = z.infer<typeof ContextGapSchema>;

export const ReadinessBreakdownSchema = z.object({
  specCoverage: z.number().min(0).max(25),
  codeAndTests: z.number().min(0).max(25),
  reviewAndCi: z.number().min(0).max(25),
  graphAndAttribution: z.number().min(0).max(25),
});
export type ReadinessBreakdown = z.infer<typeof ReadinessBreakdownSchema>;

export const ShipReadinessReportSchema = z.object({
  issueKey: z.string().min(2),
  score: z.number().int().min(0).max(100),
  minScore: z.number().int().min(0).max(100).default(75),
  verdict: VerdictSchema,
  breakdown: ReadinessBreakdownSchema,
  gaps: z.array(ContextGapSchema),
  blastRadiusPaths: z.array(z.string()).default([]),
  requiresHumanGate: z.boolean(),
  evaluatedAt: z.string(),
});
export type ShipReadinessReport = z.infer<typeof ShipReadinessReportSchema>;

export const DecisionGateOptionSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  consequence: z.string().min(1),
});
export type DecisionGateOption = z.infer<typeof DecisionGateOptionSchema>;

export const DecisionGateRequestSchema = z.object({
  gateId: z.string().min(1),
  issueKey: z.string().min(2),
  title: z.string().min(1),
  reason: z.string().min(1),
  score: z.number().int().min(0).max(100),
  verdict: VerdictSchema,
  blockingGaps: z.array(z.string()).default([]),
  options: z.array(DecisionGateOptionSchema).min(2),
  defaultOption: z.string().min(1),
  createdAt: z.string(),
});
export type DecisionGateRequest = z.infer<typeof DecisionGateRequestSchema>;
