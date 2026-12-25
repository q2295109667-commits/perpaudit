import type {
  EquityPoint,
  MetricsResult,
  NormalizedTrade,
  StreakStats,
} from './types';

function computeProfitFactor(grossProfit: number, grossLossAbs: number): number {
  if (grossLossAbs === 0) {
    return grossProfit > 0 ? Infinity : 0;
  }
  return grossProfit / grossLossAbs;
}

function computeSideMetrics(trades: NormalizedTrade[]) {
  let pnlUsd = 0;
  let wins = 0;
  let grossProfit = 0;
  let grossLossAbs = 0;

  for (const t of trades) {
    pnlUsd += t.pnlUsd;
    if (t.pnlUsd > 0) {
      wins++;
      grossProfit += t.pnlUsd;
    } else if (t.pnlUsd < 0) {
      grossLossAbs += Math.abs(t.pnlUsd);
    }
  }

  return {
    count: trades.length,
    pnlUsd,
    winRate: trades.length > 0 ? wins / trades.length : 0,
    profitFactor: computeProfitFactor(grossProfit, grossLossAbs),
  };
}

function buildEquityCurve(
  sortedTrades: NormalizedTrade[],
  initialCapital: number,
  mode: 'fixed' | 'peak',
): {
  curve: EquityPoint[];
  maxDrawdownUsd: number;
  maxDrawdownPct: number;
  maxUnderwaterTrades: number;
  maxUnderwaterHours: number;
} {
  const startCapital = Math.max(0.01, initialCapital);
  let equity = startCapital;
  let peakEquity = startCapital;
  let peakTimestamp = sortedTrades.length > 0 ? sortedTrades[0].entryTime : 0;

  let maxDrawdownUsd = 0;
  let maxDrawdownPct = 0;
  let currentUnderwaterTrades = 0;
  let maxUnderwaterTrades = 0;
  let maxUnderwaterHours = 0;

  const curve: EquityPoint[] = [];

  if (sortedTrades.length === 0) {
    return {
      curve: [
        {
          index: 0,
          timestamp: 0,
          equity: startCapital,
          drawdownUsd: 0,
          drawdownPct: 0,
          peakEquity: startCapital,
        },
      ],
      maxDrawdownUsd: 0,
      maxDrawdownPct: 0,
      maxUnderwaterTrades: 0,
      maxUnderwaterHours: 0,
    };
  }

  // Starting point before first trade
  curve.push({
    index: 0,
    timestamp: Math.min(sortedTrades[0].entryTime, sortedTrades[0].exitTime),
    equity: startCapital,
    drawdownUsd: 0,
    drawdownPct: 0,
    peakEquity: startCapital,
  });

  for (let i = 0; i < sortedTrades.length; i++) {
    const t = sortedTrades[i];
    equity += t.pnlUsd;

    if (equity >= peakEquity) {
      peakEquity = equity;
      peakTimestamp = t.exitTime;
      currentUnderwaterTrades = 0;
    } else {
      currentUnderwaterTrades++;
      if (currentUnderwaterTrades > maxUnderwaterTrades) {
        maxUnderwaterTrades = currentUnderwaterTrades;
      }
      const underwaterHours = Math.max(0, (t.exitTime - peakTimestamp) / 3_600_000);
      if (underwaterHours > maxUnderwaterHours) {
        maxUnderwaterHours = underwaterHours;
      }
    }

    const drawdownUsd = Math.max(0, peakEquity - equity);
    const denom = mode === 'fixed' ? startCapital : Math.max(0.01, peakEquity);
    const drawdownPct = (drawdownUsd / denom) * 100;

    if (drawdownUsd > maxDrawdownUsd) {
      maxDrawdownUsd = drawdownUsd;
    }
    if (drawdownPct > maxDrawdownPct) {
      maxDrawdownPct = drawdownPct;
    }

    curve.push({
      index: i + 1,
      timestamp: t.exitTime,
      equity,
      drawdownUsd,
      drawdownPct,
      peakEquity,
    });
  }

  return {
    curve,
    maxDrawdownUsd,
    maxDrawdownPct,
    maxUnderwaterTrades,
    maxUnderwaterHours,
  };
}

function computeStreaks(sortedTrades: NormalizedTrade[]): StreakStats {
  let maxWinStreak = 0;
  let maxLossStreak = 0;
  let currentStreak = 0;
  let currentStreakType: 'win' | 'loss' | 'flat' = 'flat';
  const lossStreakDistribution: Record<number, number> = {};

  let runningLossLen = 0;

  for (const t of sortedTrades) {
    if (t.pnlUsd > 0) {
      if (runningLossLen > 0) {
        lossStreakDistribution[runningLossLen] =
          (lossStreakDistribution[runningLossLen] ?? 0) + 1;
        runningLossLen = 0;
      }
      if (currentStreakType === 'win') {
        currentStreak++;
      } else {
        currentStreakType = 'win';
        currentStreak = 1;
      }
      if (currentStreak > maxWinStreak) maxWinStreak = currentStreak;
    } else if (t.pnlUsd < 0) {
      runningLossLen++;
      if (currentStreakType === 'loss') {
        currentStreak++;
      } else {
        currentStreakType = 'loss';
        currentStreak = 1;
      }
      if (currentStreak > maxLossStreak) maxLossStreak = currentStreak;
    } else {
      if (runningLossLen > 0) {
        lossStreakDistribution[runningLossLen] =
          (lossStreakDistribution[runningLossLen] ?? 0) + 1;
        runningLossLen = 0;
      }
      currentStreakType = 'flat';
      currentStreak = 0;
    }
  }

  // Flush active loss streak
  if (runningLossLen > 0) {
    lossStreakDistribution[runningLossLen] =
      (lossStreakDistribution[runningLossLen] ?? 0) + 1;
  }

  return {
    maxWinStreak,
    maxLossStreak,
    currentStreak,
    currentStreakType,
    lossStreakDistribution,
  };
}

export function computeMetrics(
  trades: NormalizedTrade[],
  initialCapital = 1000,
): MetricsResult {
  const safeCapital = initialCapital > 0 ? initialCapital : 1000;
  const sorted = [...trades].sort(
    (a, b) => a.exitTime - b.exitTime || a.entryTime - b.entryTime,
  );

  let totalPnlUsd = 0;
  let totalFeesUsd = 0;
  let totalFundingUsd = 0;
  let grossProfitUsd = 0;
  let grossLossUsd = 0; // positive magnitude
  let winCount = 0;
  let lossCount = 0;
  let breakevenCount = 0;
  let rSum = 0;
  let rCount = 0;

  const longs: NormalizedTrade[] = [];
  const shorts: NormalizedTrade[] = [];
  const pnlDistribution: number[] = [];

  for (const t of sorted) {
    totalPnlUsd += t.pnlUsd;
    totalFeesUsd += Math.abs(t.feesUsd);
    totalFundingUsd += t.fundingUsd ?? 0;
    pnlDistribution.push(t.pnlUsd);

    if (t.pnlUsd > 0) {
      winCount++;
      grossProfitUsd += t.pnlUsd;
    } else if (t.pnlUsd < 0) {
      lossCount++;
      grossLossUsd += Math.abs(t.pnlUsd);
    } else {
      breakevenCount++;
    }

    if (typeof t.rMultiple === 'number' && Number.isFinite(t.rMultiple)) {
      rSum += t.rMultiple;
      rCount++;
    }

    if (t.side === 'long') longs.push(t);
    else shorts.push(t);
  }

  const n = sorted.length;
  const winRate = n > 0 ? winCount / n : 0;
  const profitFactor = computeProfitFactor(grossProfitUsd, grossLossUsd);
  const avgWinUsd = winCount > 0 ? grossProfitUsd / winCount : 0;
  const avgLossUsd = lossCount > 0 ? grossLossUsd / lossCount : 0;
  const expectancyUsd = n > 0 ? totalPnlUsd / n : 0;
  const expectancyR = rCount > 0 ? rSum / rCount : null;
  const payoffRatio =
    avgLossUsd > 0 ? avgWinUsd / avgLossUsd : avgWinUsd > 0 ? Infinity : 0;

  // Van Tharp System Quality Number (SQN): (mean / sampleStd) * sqrt(n)
  let sqn = 0;
  if (n >= 2) {
    const mean = expectancyUsd;
    let sumSq = 0;
    for (const t of sorted) {
      const diff = t.pnlUsd - mean;
      sumSq += diff * diff;
    }
    const sampleStd = Math.sqrt(sumSq / (n - 1));
    if (sampleStd > 0) {
      const rawSqn = (mean / sampleStd) * Math.sqrt(n);
      sqn = Math.max(-20, Math.min(20, rawSqn));
    }
  }

  const fixed = buildEquityCurve(sorted, safeCapital, 'fixed');
  const peak = buildEquityCurve(sorted, safeCapital, 'peak');

  // Calmar ratio: annualized return % / peak-equity max drawdown %
  let calmarRatio = 0;
  if (n > 0) {
    const totalReturnPct = (totalPnlUsd / safeCapital) * 100;
    const firstTs = Math.min(sorted[0].entryTime, sorted[0].exitTime);
    const lastTs = sorted[n - 1].exitTime;
    const spanDays = Math.max(1, (lastTs - firstTs) / 86_400_000);
    const annualizedReturnPct =
      spanDays >= 7 ? totalReturnPct * (365 / spanDays) : totalReturnPct;

    if (peak.maxDrawdownPct > 0.0001) {
      calmarRatio = Math.max(
        -99.99,
        Math.min(99.99, annualizedReturnPct / peak.maxDrawdownPct),
      );
    } else if (annualizedReturnPct > 0) {
      calmarRatio = 99.99;
    }
  }

  return {
    tradeCount: n,
    totalPnlUsd,
    totalFeesUsd,
    totalFundingUsd,
    grossProfitUsd,
    grossLossUsd,
    winCount,
    lossCount,
    breakevenCount,
    winRate,
    profitFactor,
    avgWinUsd,
    avgLossUsd,
    expectancyUsd,
    expectancyR,
    payoffRatio,
    sqn,
    calmarRatio,
    maxDrawdownUsd: peak.maxDrawdownUsd,
    maxDrawdownPctFixed: fixed.maxDrawdownPct,
    maxDrawdownPctPeak: peak.maxDrawdownPct,
    maxUnderwaterTrades: peak.maxUnderwaterTrades,
    maxUnderwaterHours: peak.maxUnderwaterHours,
    longMetrics: computeSideMetrics(longs),
    shortMetrics: computeSideMetrics(shorts),
    streaks: computeStreaks(sorted),
    equityCurveFixed: fixed.curve,
    equityCurvePeak: peak.curve,
    pnlDistribution,
  };
}
