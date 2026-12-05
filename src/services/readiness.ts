import {
  ContextGap,
  IssueContextGraph,
  ReadinessVerdict,
  Severity,
  ShipReadinessReport,
  ShipReadinessReportSchema,
} from '../types/context.js';

export interface ReadinessPolicy {
  minScore?: number;
  staleAdrDays?: number;
  highChurnLines?: number;
  sensitivePathPatterns?: RegExp[];
  now?: () => Date;
}

const DEFAULT_SENSITIVE_PATTERNS: RegExp[] = [
  /(^|\/)(auth|security|crypto|permissions|rbac|acl|billing|payments|migrations?)\//i,
  /manifest\.ya?ml$/i,
  /(^|\/)(schema|terraform|k8s|helm)\//i,
];

const SEVERITY_RANK: Record<Severity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function daysBetween(isoDate: string, reference: Date): number {
  const parsed = Date.parse(isoDate);
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.floor((reference.getTime() - parsed) / (1000 * 60 * 60 * 24)));
}

/**
 * Deterministic, auditable Ship Readiness & Context Gap analyzer.
 * Zero LLM hallucination: every point deduction and every gap maps to concrete
 * Jira, Confluence, Bitbucket, or Teamwork Graph evidence.
 */
export function evaluateShipReadiness(
  graph: IssueContextGraph,
  policy: ReadinessPolicy = {},
): ShipReadinessReport {
  const minScore = policy.minScore ?? 75;
  const staleAdrDays = policy.staleAdrDays ?? 90;
  const highChurnLines = policy.highChurnLines ?? 400;
  const sensitivePatterns = policy.sensitivePathPatterns ?? DEFAULT_SENSITIVE_PATTERNS;
  const now = (policy.now ?? (() => new Date()))();

  const gaps: ContextGap[] = [];
  const blastRadiusSet = new Set<string>();

  // 1. Spec & ADR coverage (25 pts)
  let specCoverage = 25;
  const activeSpecs = graph.confluenceDocs.filter((d) => d.status === 'current');
  if (activeSpecs.length === 0) {
    specCoverage -= 15;
    gaps.push({
      id: `gap-spec-${graph.issue.key}`,
      code: 'MISSING_SPEC_OR_ADR',
      severity: 'high',
      title: 'No current Confluence ADR or technical spec linked',
      detail: `Issue ${graph.issue.key} has ${graph.confluenceDocs.length} linked Confluence page(s), none with status "current".`,
      remediation: 'Link a current Confluence ADR, RFC, or technical specification documenting design decisions and rollback plan.',
      evidence: graph.confluenceDocs.map((d) => `${d.title} (${d.status})`),
    });
  } else {
    const staleDocs = activeSpecs.filter((d) => daysBetween(d.lastUpdatedAt, now) > staleAdrDays);
    if (staleDocs.length > 0) {
      specCoverage -= 7;
      gaps.push({
        id: `gap-stale-adr-${graph.issue.key}`,
        code: 'STALE_ADR_ASSUMPTION',
        severity: 'medium',
        title: `${staleDocs.length} linked Confluence ADR/spec older than ${staleAdrDays} days`,
        detail: 'Stale architecture docs frequently drift from current API contracts and deployment constraints.',
        remediation: 'Review and re-attest linked ADR assumptions against the current pull request diff.',
        evidence: staleDocs.map((d) => `${d.title} (updated ${d.lastUpdatedAt})`),
      });
    }
  }

  if (!graph.issue.acceptanceCriteriaPresent) {
    specCoverage -= 8;
    gaps.push({
      id: `gap-ac-${graph.issue.key}`,
      code: 'MISSING_ACCEPTANCE_CRITERIA',
      severity: 'medium',
      title: 'Acceptance criteria missing on Jira issue',
      detail: `Jira issue ${graph.issue.key} does not declare explicit acceptance criteria.`,
      remediation: 'Add verifiable acceptance criteria to the Jira description before merge.',
      evidence: [graph.issue.key],
    });
  }
  specCoverage = Math.max(0, specCoverage);

  // 2. Code, blast radius & test coverage (25 pts)
  let codeAndTests = 25;
  const openOrMergedPrs = graph.pullRequests.filter((p) => p.state !== 'DECLINED');
  let sensitiveUnreviewed = false;

  for (const pr of openOrMergedPrs) {
    for (const file of pr.filesChanged) {
      if (sensitivePatterns.some((rx) => rx.test(file))) {
        blastRadiusSet.add(file);
      }
    }
    const churn = pr.linesAdded + pr.linesRemoved;
    const hasTests = pr.testFilesChanged.length > 0;

    if ((churn >= highChurnLines || blastRadiusSet.size > 0) && !hasTests) {
      codeAndTests -= 15;
      gaps.push({
        id: `gap-untested-${pr.prId}`,
        code: 'HIGH_BLAST_RADIUS_UNTESTED',
        severity: 'critical',
        title: `PR #${pr.prId} touches high-risk or high-churn code with zero test changes`,
        detail: `${pr.repoSlug}#${pr.prId} modifies ${pr.filesChanged.length} file(s) (+${pr.linesAdded}/-${pr.linesRemoved}) with no corresponding test files.`,
        remediation: 'Add unit/integration tests covering the changed paths before merging.',
        evidence: pr.filesChanged.slice(0, 8),
      });
    }

    if (blastRadiusSet.size > 0 && pr.reviewersApproved < 1) {
      sensitiveUnreviewed = true;
      codeAndTests -= 10;
      gaps.push({
        id: `gap-sensitive-review-${pr.prId}`,
        code: 'SENSITIVE_PATH_UNREVIEWED',
        severity: 'critical',
        title: `Sensitive blast-radius paths in PR #${pr.prId} lack reviewer approval`,
        detail: `PR #${pr.prId} touches ${blastRadiusSet.size} sensitive path(s) with ${pr.reviewersApproved}/${pr.reviewersTotal} approvals.`,
        remediation: 'Obtain explicit code-owner approval or raise a Human Decision Gate.',
        evidence: Array.from(blastRadiusSet).slice(0, 8),
      });
    }
  }
  codeAndTests = Math.max(0, codeAndTests);

  // 3. Review & CI health (25 pts)
  let reviewAndCi = 25;
  const failedCi = openOrMergedPrs.filter((p) => p.ciStatus === 'FAILED');
  const unknownOrRunningCi = openOrMergedPrs.filter((p) => p.ciStatus === 'UNKNOWN' || p.ciStatus === 'RUNNING');
  if (failedCi.length > 0) {
    reviewAndCi -= 20;
    gaps.push({
      id: `gap-ci-fail-${graph.issue.key}`,
      code: 'CI_NOT_GREEN',
      severity: 'critical',
      title: `${failedCi.length} linked PR(s) have failing CI checks`,
      detail: 'Shipping with failing automated checks violates merge readiness.',
      remediation: 'Fix failing CI checks and re-run verification before merge.',
      evidence: failedCi.map((p) => `${p.repoSlug}#${p.prId} (${p.ciStatus})`),
    });
  } else if (unknownOrRunningCi.length > 0) {
    reviewAndCi -= 10;
    gaps.push({
      id: `gap-ci-pending-${graph.issue.key}`,
      code: 'CI_NOT_GREEN',
      severity: 'medium',
      title: `${unknownOrRunningCi.length} linked PR(s) have incomplete CI status`,
      detail: 'CI has not reported a passing build yet.',
      remediation: 'Wait for CI checks to pass before merging.',
      evidence: unknownOrRunningCi.map((p) => `${p.repoSlug}#${p.prId} (${p.ciStatus})`),
    });
  }
  reviewAndCi = Math.max(0, reviewAndCi);

  // 4. Teamwork Graph blockers & attribution (25 pts)
  let graphAndAttribution = 25;
  const unresolvedBlockers = graph.teamworkEdges.filter(
    (e) => e.relation === 'IS_BLOCKED_BY' && !e.resolved,
  );
  if (unresolvedBlockers.length > 0) {
    graphAndAttribution -= 15;
    gaps.push({
      id: `gap-blockers-${graph.issue.key}`,
      code: 'UNRESOLVED_BLOCKER_EDGE',
      severity: 'critical',
      title: `${unresolvedBlockers.length} unresolved Teamwork Graph blocker(s)`,
      detail: 'Upstream dependencies in Atlassian Teamwork Graph are still open.',
      remediation: 'Resolve blocking issues or explicitly waive them via a Human Decision Gate.',
      evidence: unresolvedBlockers.map((e) => `${e.targetId}: ${e.targetLabel}`),
    });
  }

  const hasTeamOwner = graph.teamworkEdges.some((e) => e.relation === 'OWNED_BY_TEAM');
  if (!graph.issue.assignee || !hasTeamOwner) {
    graphAndAttribution -= 8;
    gaps.push({
      id: `gap-attribution-${graph.issue.key}`,
      code: 'MISSING_ATTRIBUTION',
      severity: 'low',
      title: 'Incomplete owner or owning-team attribution',
      detail: `Assignee=${graph.issue.assignee ?? 'unassigned'}, Teamwork Graph owning team=${hasTeamOwner ? 'linked' : 'missing'}.`,
      remediation: 'Assign a responsible engineer and link the owning team in Teamwork Graph.',
      evidence: [graph.issue.key],
    });
  }
  graphAndAttribution = Math.max(0, graphAndAttribution);

  const score = specCoverage + codeAndTests + reviewAndCi + graphAndAttribution;
  const hasCritical = gaps.some((g) => g.severity === 'critical');

  let verdict: ReadinessVerdict = 'READY';
  if (hasCritical || score < Math.min(55, minScore)) {
    verdict = 'BLOCKED';
  } else if (score < minScore || gaps.some((g) => g.severity === 'high')) {
    verdict = 'NEEDS_CONTEXT';
  }

  const requiresHumanGate = verdict === 'BLOCKED' || sensitiveUnreviewed || score < minScore;

  // Sort gaps highest severity first
  gaps.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);

  return ShipReadinessReportSchema.parse({
    issueKey: graph.issue.key,
    score,
    minScore,
    verdict,
    breakdown: {
      specCoverage,
      codeAndTests,
      reviewAndCi,
      graphAndAttribution,
    },
    gaps,
    blastRadiusPaths: Array.from(blastRadiusSet).sort(),
    requiresHumanGate,
    evaluatedAt: now.toISOString(),
  });
}

export function filterGapsBySeverity(
  gaps: ContextGap[],
  minSeverity: Severity = 'low',
): ContextGap[] {
  const floor = SEVERITY_RANK[minSeverity];
  return gaps.filter((g) => SEVERITY_RANK[g.severity] >= floor);
}
