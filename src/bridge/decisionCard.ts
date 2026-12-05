import crypto from 'node:crypto';
import {
  DecisionGateRequest,
  DecisionGateRequestSchema,
  ShipReadinessReport,
} from '../types/context.js';

export interface SignedDecisionEnvelope {
  payload: DecisionGateRequest;
  signature: string;
  algorithm: 'hmac-sha256';
  timestamp: string;
}

export interface BridgeDispatchResult {
  delivered: boolean;
  gateId: string;
  envelope: SignedDecisionEnvelope;
  httpStatus?: number;
  error?: string;
}

export function buildDecisionGateRequest(
  report: ShipReadinessReport,
  reason: string,
  now: () => Date = () => new Date(),
): DecisionGateRequest {
  const gateId = `acgate-${crypto.randomBytes(6).toString('hex')}`;
  return DecisionGateRequestSchema.parse({
    gateId,
    issueKey: report.issueKey,
    title: `Ship Readiness Gate — ${report.issueKey} (${report.score}/100 ${report.verdict})`,
    reason: reason.trim() || `Ship readiness is ${report.score}/100 (${report.verdict}).`,
    score: report.score,
    verdict: report.verdict,
    blockingGaps: report.gaps
      .filter((g) => g.severity === 'critical' || g.severity === 'high')
      .map((g) => `[${g.severity.toUpperCase()}] ${g.title}`),
    options: [
      {
        key: 'hold',
        label: 'Hold for review',
        consequence: 'Keeps merge blocked until gaps are resolved.',
      },
      {
        key: 'approve_override',
        label: 'Approve with override',
        consequence: 'Records human sign-off and allows merge despite current gaps.',
      },
      {
        key: 'reject',
        label: 'Block merge',
        consequence: 'Explicitly rejects merge and notifies the PR author.',
      },
    ],
    defaultOption: 'hold',
    createdAt: now().toISOString(),
  });
}

export function signDecisionGate(
  request: DecisionGateRequest,
  secret: string,
  now: () => Date = () => new Date(),
): SignedDecisionEnvelope {
  if (!secret || secret.length < 16) {
    throw new Error('Bridge signing secret must be at least 16 characters');
  }
  const timestamp = now().toISOString();
  const canonical = JSON.stringify({ timestamp, payload: request });
  const signature = crypto
    .createHmac('sha256', secret)
    .update(canonical, 'utf8')
    .digest('hex');

  return {
    payload: request,
    signature,
    algorithm: 'hmac-sha256',
    timestamp,
  };
}

export function verifySignedDecisionGate(
  envelope: SignedDecisionEnvelope,
  secret: string,
): boolean {
  if (!secret || envelope.algorithm !== 'hmac-sha256') return false;
  const canonical = JSON.stringify({
    timestamp: envelope.timestamp,
    payload: envelope.payload,
  });
  const expected = crypto
    .createHmac('sha256', secret)
    .update(canonical, 'utf8')
    .digest('hex');

  const sigBuf = Buffer.from(envelope.signature, 'hex');
  const expBuf = Buffer.from(expected, 'hex');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

/**
 * Optional sovereign webhook bridge to local-first awdesk / awdk Decision Cards.
 * Only transmits structured readiness metadata & gap summaries — never source code.
 */
export async function dispatchDecisionGate(
  envelope: SignedDecisionEnvelope,
  webhookUrl?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<BridgeDispatchResult> {
  if (!webhookUrl) {
    return {
      delivered: false,
      gateId: envelope.payload.gateId,
      envelope,
    };
  }

  try {
    const res = await fetchImpl(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AitherContext-Signature': `sha256=${envelope.signature}`,
        'X-AitherContext-Timestamp': envelope.timestamp,
      },
      body: JSON.stringify(envelope),
    });
    return {
      delivered: res.ok,
      gateId: envelope.payload.gateId,
      envelope,
      httpStatus: res.status,
      error: res.ok ? undefined : `Bridge HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      delivered: false,
      gateId: envelope.payload.gateId,
      envelope,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
