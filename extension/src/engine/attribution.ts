import type {
  AttributionResult,
  BucketStats,
  HeatmapCell,
  NormalizedTrade,
} from './types';

const HOLD_BUCKETS = ['<15m', '15m-1h', '1h-4h', '4h-24h', '>24h'] as const;

function classifyHoldDuration(durationMs: number): (typeof HOLD_BUCKETS)[number] {
  const mins = Math.max(0, durationMs) / 60_000;
  if (mins < 15) return '<15m';
  if (mins < 60) return '15m-1h';
  if (mins < 240) return '1h-4h';
  if (mins < 1440) return '4h-24h';
  return '>24h';
}

function finalizeBuckets(map: Map<string, NormalizedTrade[]>): BucketStats[] {
  const out: BucketStats[] = [];
  for (const [key, list] of map.entries()) {
    let pnlUsd = 0;
    let wins = 0;
    let grossProfit = 0;
    let grossLossAbs = 0;

    for (const t of list) {
      pnlUsd += t.pnlUsd;
      if (t.pnlUsd > 0) {
        wins++;
        grossProfit += t.pnlUsd;
      } else if (t.pnlUsd < 0) {
        grossLossAbs += Math.abs(t.pnlUsd);
      }
    }

    out.push({
      key,
      count: list.length,
      pnlUsd,
      winRate: list.length > 0 ? wins / list.length : 0,
      profitFactor:
        grossLossAbs === 0 ? (grossProfit > 0 ? Infinity : 0) : grossProfit / grossLossAbs,
      avgPnlUsd: list.length > 0 ? pnlUsd / list.length : 0,
    });
  }
  return out;
}

export function computeAttribution(trades: NormalizedTrade[]): AttributionResult {
  const symMap = new Map<string, NormalizedTrade[]>();
  const symSideMap = new Map<string, NormalizedTrade[]>();
  const holdMap = new Map<string, NormalizedTrade[]>();
  for (const b of HOLD_BUCKETS) {
    holdMap.set(b, []);
  }

  // Full 7x24 UTC heatmap matrix
  const heatmapPnl = new Float64Array(168);
  const heatmapCount = new Int32Array(168);
  const heatmapWins = new Int32Array(168);

  for (const t of trades) {
    // By Symbol
    const sList = symMap.get(t.symbol) ?? [];
    sList.push(t);
    symMap.set(t.symbol, sList);

    // By Symbol × Side
    const sideLabel = t.side === 'long' ? 'LONG' : 'SHORT';
    const ssKey = `${t.symbol} ${sideLabel}`;
    const ssList = symSideMap.get(ssKey) ?? [];
    ssList.push(t);
    symSideMap.set(ssKey, ssList);

    // By Hold Duration
    const holdKey = classifyHoldDuration(t.exitTime - t.entryTime);
    holdMap.get(holdKey)!.push(t);

    // UTC Heatmap (entry time represents execution timing)
    const refTs = t.entryTime > 0 ? t.entryTime : t.exitTime;
    const d = new Date(refTs);
    if (!Number.isNaN(d.getTime())) {
      const weekday = d.getUTCDay(); // 0=Sun..6=Sat
      const hour = d.getUTCHours(); // 0..23
      const idx = weekday * 24 + hour;
      heatmapCount[idx]++;
      heatmapPnl[idx] += t.pnlUsd;
      if (t.pnlUsd > 0) heatmapWins[idx]++;
    }
  }

  const bySymbol = finalizeBuckets(symMap).sort((a, b) => b.pnlUsd - a.pnlUsd);
  const bySymbolSide = finalizeBuckets(symSideMap).sort((a, b) => b.pnlUsd - a.pnlUsd);
  const byHoldDuration = finalizeBuckets(holdMap).sort(
    (a, b) =>
      HOLD_BUCKETS.indexOf(a.key as (typeof HOLD_BUCKETS)[number]) -
      HOLD_BUCKETS.indexOf(b.key as (typeof HOLD_BUCKETS)[number]),
  );

  const heatmapUtc: HeatmapCell[] = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    for (let hour = 0; hour < 24; hour++) {
      const idx = weekday * 24 + hour;
      const count = heatmapCount[idx];
      heatmapUtc.push({
        weekday,
        hour,
        count,
        pnlUsd: heatmapPnl[idx],
        winRate: count > 0 ? heatmapWins[idx] / count : 0,
      });
    }
  }

  const bestBucket = bySymbolSide.length > 0 ? bySymbolSide[0] : undefined;
  const worstBucket =
    bySymbolSide.length > 0 ? bySymbolSide[bySymbolSide.length - 1] : undefined;

  return {
    bySymbol,
    bySymbolSide,
    byHoldDuration,
    heatmapUtc,
    bestBucket,
    worstBucket,
  };
}
