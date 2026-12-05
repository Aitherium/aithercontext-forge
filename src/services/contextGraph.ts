import {
  BitbucketPrDiffSummary,
  ConfluenceAdrLink,
  IssueContextGraph,
  IssueContextGraphSchema,
  JiraIssueSummary,
  TeamworkGraphEdge,
} from '../types/context.js';

/**
 * Adapter boundary for fetching live Atlassian product data.
 * In Forge runtime this is backed by `@forge/api` (`asApp()` / `asUser()`).
 * In unit/integration tests or local CLI previews, any clean adapter implementing
 * this interface can be injected — zero hardcoded mock branches in core logic.
 */
export interface AtlassianProductAdapter {
  fetchJiraIssue(issueKey: string): Promise<JiraIssueSummary>;
  fetchLinkedConfluenceDocs(issueKey: string): Promise<ConfluenceAdrLink[]>;
  fetchLinkedPullRequests(issueKey: string): Promise<BitbucketPrDiffSummary[]>;
  fetchTeamworkGraphEdges(issueKey: string): Promise<TeamworkGraphEdge[]>;
}

export interface ContextGraphOptions {
  now?: () => Date;
}

/**
 * Aggregates Jira issue metadata, Confluence ADRs/specs, Bitbucket PR diff summaries,
 * and Atlassian Teamwork Graph edges into a single schema-validated IssueContextGraph.
 */
export class ContextGraphService {
  private readonly adapter: AtlassianProductAdapter;
  private readonly now: () => Date;

  constructor(adapter: AtlassianProductAdapter, options: ContextGraphOptions = {}) {
    this.adapter = adapter;
    this.now = options.now ?? (() => new Date());
  }

  async getIssueContextGraph(issueKey: string): Promise<IssueContextGraph> {
    const normalizedKey = issueKey.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+-\d+$/.test(normalizedKey)) {
      throw new Error(`Invalid Jira issue key: "${issueKey}"`);
    }

    const [issue, confluenceDocs, pullRequests, rawEdges] = await Promise.all([
      this.adapter.fetchJiraIssue(normalizedKey),
      this.adapter.fetchLinkedConfluenceDocs(normalizedKey),
      this.adapter.fetchLinkedPullRequests(normalizedKey),
      this.adapter.fetchTeamworkGraphEdges(normalizedKey),
    ]);

    // Synthesize explicit cross-product graph edges from fetched Confluence & Bitbucket
    // links if the Teamwork Graph response did not already emit them (deduplicated).
    const edgeKeys = new Set(rawEdges.map((e) => `${e.sourceId}|${e.relation}|${e.targetId}`));
    const mergedEdges: TeamworkGraphEdge[] = [...rawEdges];

    for (const doc of confluenceDocs) {
      const k = `${normalizedKey}|DOCUMENTED_BY|${doc.pageId}`;
      if (!edgeKeys.has(k)) {
        edgeKeys.add(k);
        mergedEdges.push({
          sourceId: normalizedKey,
          targetId: doc.pageId,
          relation: 'DOCUMENTED_BY',
          targetType: 'page',
          targetLabel: doc.title,
          resolved: doc.status === 'current',
        });
      }
    }

    for (const pr of pullRequests) {
      const k = `${normalizedKey}|IMPLEMENTED_BY|${pr.prId}`;
      if (!edgeKeys.has(k)) {
        edgeKeys.add(k);
        mergedEdges.push({
          sourceId: normalizedKey,
          targetId: pr.prId,
          relation: 'IMPLEMENTED_BY',
          targetType: 'pull_request',
          targetLabel: `${pr.repoSlug}#${pr.prId}: ${pr.title}`,
          resolved: pr.state === 'MERGED' || pr.ciStatus === 'PASSED',
        });
      }
    }

    return IssueContextGraphSchema.parse({
      issue,
      confluenceDocs,
      pullRequests,
      teamworkEdges: mergedEdges,
      fetchedAt: this.now().toISOString(),
    });
  }
}
