import { LedgerPanelPayload } from '../resolvers/index.js';
import { ReadinessVerdict, Severity } from '../types/context.js';

export interface PanelDisplayModel {
  headerTitle: string;
  scoreLabel: string;
  verdictBadge: {
    text: ReadinessVerdict;
    tone: 'success' | 'warning' | 'danger';
  };
  metrics: Array<{ label: string; value: string }>;
  gapRows: Array<{
    id: string;
    severity: Severity;
    title: string;
    remediation: string;
  }>;
  blastRadiusCount: number;
  showHumanGateButton: boolean;
}

/**
 * Pure presentation model for the Atlassian Forge UI Kit Issue Panel.
 * Keeps UI state deterministic and 100% unit-testable without a browser DOM.
 */
export function buildPanelDisplayModel(ledger: LedgerPanelPayload): PanelDisplayModel {
  const { graph, report } = ledger;
  const tone =
    report.verdict === 'READY'
      ? 'success'
      : report.verdict === 'NEEDS_CONTEXT'
        ? 'warning'
        : 'danger';

  return {
    headerTitle: `${graph.issue.key} · Ship Readiness & Context Ledger`,
    scoreLabel: `${report.score}/100 (min ${report.minScore})`,
    verdictBadge: {
      text: report.verdict,
      tone,
    },
    metrics: [
      { label: 'Spec & ADR Coverage', value: `${report.breakdown.specCoverage}/25` },
      { label: 'Code & Test Safety', value: `${report.breakdown.codeAndTests}/25` },
      { label: 'Review & CI Health', value: `${report.breakdown.reviewAndCi}/25` },
      { label: 'Teamwork Graph & Owners', value: `${report.breakdown.graphAndAttribution}/25` },
    ],
    gapRows: report.gaps.map((g) => ({
      id: g.id,
      severity: g.severity,
      title: g.title,
      remediation: g.remediation,
    })),
    blastRadiusCount: report.blastRadiusPaths.length,
    showHumanGateButton: report.requiresHumanGate,
  };
}
