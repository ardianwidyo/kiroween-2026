import type { NodeReport } from './guards';

export type NodeDisplayStatus =
  'alive' | 'starved' | 'partial' | 'cursed' | 'adrift' | 'unknown' | 'invalid';

export type NodeVisualEffect = 'ectoplasm' | 'tombstone' | 'dimmed' | 'blood' | 'none';

export interface NodeDisplayInfo {
  readonly status: NodeDisplayStatus;
  readonly badge: string;
  readonly effect: NodeVisualEffect;
}

export interface DisplayOptions {
  readonly stale: boolean;
  readonly hasLocalProblem: boolean;
  readonly upstreamLabels?: Readonly<Record<string, string>>;
}

export function nodeDisplayStatus(
  report: NodeReport | undefined,
  options: DisplayOptions,
): NodeDisplayInfo {
  if (options.hasLocalProblem) {
    return {
      status: 'invalid',
      badge: 'Needs attention',
      effect: 'blood',
    };
  }

  if (!report) {
    return {
      status: 'unknown',
      badge: 'Not run yet',
      effect: 'none',
    };
  }

  if (report.status === 'error') {
    return {
      status: 'cursed',
      badge: 'Cursed',
      effect: 'tombstone',
    };
  }

  if (report.status === 'skipped') {
    return {
      status: 'adrift',
      badge: 'Not part of the run',
      effect: 'dimmed',
    };
  }

  // report.status === 'success'
  const upstreamCount = report.upstreamErrors.length;
  if (upstreamCount === 0) {
    return {
      status: 'alive',
      badge: `✓ ${report.count}`,
      effect: 'ectoplasm',
    };
  }

  if (report.count === 0) {
    const firstUpstreamId = report.upstreamErrors[0] ?? 'upstream';
    const upstreamLabel = options.upstreamLabels?.[firstUpstreamId] ?? firstUpstreamId;
    return {
      status: 'starved',
      badge: `No input — ${upstreamLabel} is cursed`,
      effect: 'none',
    };
  }

  return {
    status: 'partial',
    badge: `✓ ${report.count} · ${upstreamCount} cursed upstream`,
    effect: 'ectoplasm',
  };
}

export function isEdgeFlowing(fromReport: NodeReport | undefined, stale: boolean): boolean {
  if (stale || !fromReport) {
    return false;
  }
  if (fromReport.status !== 'success') {
    return false;
  }
  return fromReport.count > 0;
}
