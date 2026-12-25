import type {
  FrictionPoint,
  NormalizedTrade,
  StressResult,
  TopKDropResult,
} from './types';

const TOP_K_LEVELS = [1, 3, 5] as const;
const FRICTION_BPS_STEPS = [0, 2, 4, 6, 8, 10, 12, 15, 20] as const;

function calcTotals(pnls: number[]) {
  let totalPnl = 0;
  let grossProfit = 0;
  let grossLossAbs = 0;
  for (const p of pnls) {
    totalPnl += p;
    if (p > 0) grossProfit += p;
    else if (p < 0) grossLossAbs += Math.abs(p);
  }
  const profitFactor =
    grossLossAbs === 0 ? (grossProfit > 0 ? Infinity : 0) : grossProfit / grossLossAbs;
  return { totalPnl, grossProfit, grossLossAbs, profitFactor };
}

export function computeStress(
  trades: NormalizedTrade[],
  extraBpsPerSide = 0,
  _initialCapital = 1000,
): StressResult {
  void extraBpsPerSide; // UI applies custom bps live using frictionCurve / trade adjustment; keep signature compatible.

  if (trades.length === 0) {
    return {
      topKDrops: TOP_K_LEVELS.map((k) => ({
        k,
        totalPnlUsd: 0,
        profitFactor: 0,
        pnlRetentionPct: 0,
        droppedTradeIds: [],
      })),
      frictionCurve: FRICTION_BPS_STEPS.map((bps) => ({
        extraBpsPerSide: bps,
        adjustedPnlUsd: 0,
        profitFactor: 0,
        expectancyUsd: 0,
      })),
      breakevenExtraBps: null,
      fundingDragUsd: 0,
      adjustedFundingPnlUsd: 0,
      luckDependencyFlag: 'LOW',
    };
  }

  const basePnls = trades.map((t) => t.pnlUsd);
  const baseTotals = calcTotals(basePnls);

  // Rank trades descending by PnL to isolate outlier wins
  const rankedByPnl = [...trades].sort((a, b) => b.pnlUsd - a.pnlUsd);

  const topKDrops: TopKDropResult[] = TOP_K_LEVELS.map((k) => {
    const dropSlice = rankedByPnl.slice(0, Math.min(k, rankedByPnl.length));
    const droppedIds = new Set(dropSlice.map((t) => t.id));
    const remainingPnls: number[] = [];
    for (const t of trades) {
      if (!droppedIds.has(t.id)) {
        remainingPnls.push(t.pnlUsd);
      }
    }
    const remTotals = calcTotals(remainingPnls);
    const pnlRetentionPct =
      baseTotals.totalPnl > 0
        ? (remTotals.totalPnl / baseTotals.totalPnl) * 100
        : remTotals.totalPnl >= baseTotals.totalPnl
          ? 100
          : 0;

    return {
      k,
      totalPnlUsd: remTotals.totalPnl,
      profitFactor: remTotals.profitFactor,
      pnlRetentionPct,
      droppedTradeIds: Array.from(droppedIds),
    };
  });

  // Slippage / fee sensitivity curve: round-trip cost = 2 * (extraBps / 10000) * qtyOrNotional
  let totalNotional = 0;
  for (const t of trades) {
    totalNotional += Math.max(0, t.qtyOrNotional);
  }

  const frictionCurve: FrictionPoint[] = FRICTION_BPS_STEPS.map((bps) => {
    const adjustedPnls = trades.map((t) => {
      const roundTripCost = (2 * bps * Math.max(0, t.qtyOrNotional)) / 10_000;
      return t.pnlUsd - roundTripCost;
    });
    const totals = calcTotals(adjustedPnls);
    return {
      extraBpsPerSide: bps,
      adjustedPnlUsd: totals.totalPnl,
      profitFactor: totals.profitFactor,
      expectancyUsd: totals.totalPnl / trades.length,
    };
  });

  // Analytical breakeven extra bps per side
  const costPerBps = (2 * totalNotional) / 10_000;
  let breakevenExtraBps: number | null = null;
  if (costPerBps > 0) {
    breakevenExtraBps = baseTotals.totalPnl > 0 ? baseTotals.totalPnl / costPerBps : 0;
  }

  // Funding drag aggregation (negative values = paid funding cost; positive = funding rebate).
  // Only add when the CSV's realized PnL excludes funding fees.
  let fundingDragUsd = 0;
  for (const t of trades) {
    fundingDragUsd += t.fundingUsd ?? 0;
  }
  const adjustedFundingPnlUsd = baseTotals.totalPnl + fundingDragUsd;

  // Luck dependency classification based on Top-3 (or Top-1 for tiny samples) retention
  const refDrop = trades.length >= 6 ? topKDrops[1] : topKDrops[0];
  let luckDependencyFlag: 'LOW' | 'MODERATE' | 'HIGH';
  if (baseTotals.totalPnl <= 0 || refDrop.totalPnlUsd <= 0 || refDrop.pnlRetentionPct < 25) {
    luckDependencyFlag = 'HIGH';
  } else if (refDrop.pnlRetentionPct < 60) {
    luckDependencyFlag = 'MODERATE';
  } else {
    luckDependencyFlag = 'LOW';
  }

  return {
    topKDrops,
    frictionCurve,
    breakevenExtraBps,
    fundingDragUsd,
    adjustedFundingPnlUsd,
    luckDependencyFlag,
  };
}
