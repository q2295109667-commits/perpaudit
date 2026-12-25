import { computeMetrics } from './metrics';
import type {
  EdgeDriftStatus,
  NormalizedTrade,
  PeriodMetrics,
  WalkForwardResult,
} from './types';

function toPeriodMetrics(
  trades: NormalizedTrade[],
  initialCapital: number,
): PeriodMetrics {
  const m = computeMetrics(trades, initialCapital);
  return {
    count: m.tradeCount,
    pnlUsd: m.totalPnlUsd,
    winRate: m.winRate,
    profitFactor: m.profitFactor,
    expectancyUsd: m.expectancyUsd,
    maxDrawdownPct: m.maxDrawdownPctPeak,
  };
}

function emptyPeriod(): PeriodMetrics {
  return {
    count: 0,
    pnlUsd: 0,
    winRate: 0,
    profitFactor: 0,
    expectancyUsd: 0,
    maxDrawdownPct: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function finitePf(pf: number): number {
  if (!Number.isFinite(pf)) return pf > 0 ? 10 : 0;
  return clamp(pf, 0, 10);
}

export function computeWalkForward(
  trades: NormalizedTrade[],
  splitRatio = 0.6,
  initialCapital = 1000,
): WalkForwardResult {
  const ratio = clamp(splitRatio, 0.2, 0.8);
  const sorted = [...trades].sort(
    (a, b) => a.exitTime - b.exitTime || a.entryTime - b.entryTime,
  );

  if (sorted.length < 4) {
    const single = sorted.length > 0 ? toPeriodMetrics(sorted, initialCapital) : emptyPeriod();
    return {
      splitRatio: ratio,
      is: single,
      oos: emptyPeriod(),
      pfDecayPct: 0,
      expectancyDecayPct: 0,
      winRateDriftPct: 0,
      edgeDriftScore: 50,
      status: 'WATCH',
      summary:
        'At least 4 closed trades are required for a meaningful in-sample vs out-of-sample walk-forward check.',
    };
  }

  const splitIndex = clamp(
    Math.round(sorted.length * ratio),
    1,
    sorted.length - 1,
  );
  const isTrades = sorted.slice(0, splitIndex);
  const oosTrades = sorted.slice(splitIndex);

  const is = toPeriodMetrics(isTrades, initialCapital);
  const oos = toPeriodMetrics(oosTrades, initialCapital);

  const isPf = finitePf(is.profitFactor);
  const oosPf = finitePf(oos.profitFactor);

  // Positive decay means OOS deteriorated compared to IS
  const pfDecayPct =
    isPf > 0 ? clamp(((isPf - oosPf) / isPf) * 100, -100, 200) : 0;

  let expectancyDecayPct = 0;
  if (is.expectancyUsd > 0) {
    expectancyDecayPct = clamp(
      ((is.expectancyUsd - oos.expectancyUsd) / is.expectancyUsd) * 100,
      -100,
      250,
    );
  } else if (is.expectancyUsd < 0 && oos.expectancyUsd < is.expectancyUsd) {
    expectancyDecayPct = 100;
  } else if (is.expectancyUsd < 0 && oos.expectancyUsd > 0) {
    expectancyDecayPct = -50;
  }

  // Signed percentage points: negative = WR dropped in OOS
  const winRateDriftPct = (oos.winRate - is.winRate) * 100;

  // Compute Edge Drift Risk Score (0 = healthy/consistent, 100 = severe overfit risk)
  let risk = 0;

  // PF degradation contribution (up to 40 pts)
  if (pfDecayPct > 0) {
    risk += clamp(pfDecayPct * 0.55, 0, 40);
  } else {
    risk += clamp(pfDecayPct * 0.1, -5, 0);
  }

  // Expectancy degradation contribution (up to 35 pts)
  if (expectancyDecayPct > 0) {
    risk += clamp(expectancyDecayPct * 0.35, 0, 35);
  }

  // Win-rate drop contribution (up to 15 pts)
  if (winRateDriftPct < 0) {
    risk += clamp(Math.abs(winRateDriftPct) * 0.75, 0, 15);
  }

  // Explicit penalty when OOS flips negative after positive IS
  if (is.pnlUsd > 0 && oos.pnlUsd < 0) {
    risk += 20;
  } else if (oos.pnlUsd < 0 && is.pnlUsd <= 0) {
    risk += 35;
  }

  const edgeDriftScore = Math.round(clamp(risk, 0, 100));

  let status: EdgeDriftStatus;
  let summary: string;

  if (edgeDriftScore < 35) {
    status = 'HEALTHY';
    summary =
      'Out-of-sample expectancy and profit factor hold up well relative to the in-sample period. Low curve-fitting signal.';
  } else if (edgeDriftScore < 65) {
    status = 'WATCH';
    summary =
      'Moderate edge decay detected between in-sample and out-of-sample periods. Review regime sensitivity and position sizing.';
  } else {
    status = 'OVERFIT RISK';
    summary =
      'Sharp performance drop in the out-of-sample window indicates high overfitting or regime-change risk. Re-validate before scaling capital.';
  }

  return {
    splitRatio: ratio,
    is,
    oos,
    pfDecayPct,
    expectancyDecayPct,
    winRateDriftPct,
    edgeDriftScore,
    status,
    summary,
  };
}
