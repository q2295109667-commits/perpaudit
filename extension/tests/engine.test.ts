import { describe, expect, it } from 'vitest';
import {
  computeAttribution,
  computeKelly,
  computeMetrics,
  computeStress,
  computeWalkForward,
  getSampleTrades,
  runMonteCarlo,
  SAMPLE_INITIAL_CAPITAL,
  type NormalizedTrade,
} from '../src/engine';

function makeTrade(
  id: string,
  pnlUsd: number,
  overrides: Partial<NormalizedTrade> = {},
): NormalizedTrade {
  const idx = Number(id.replace(/\D/g, '')) || 1;
  const entryTime = Date.UTC(2026, 10, 1, 0, 0, 0) + idx * 4 * 3_600_000;
  return {
    id,
    symbol: 'BTCUSDT',
    side: 'long',
    entryTime,
    exitTime: entryTime + 2 * 3_600_000,
    pnlUsd,
    feesUsd: 2,
    qtyOrNotional: 5000,
    fundingUsd: -0.5,
    ...overrides,
  };
}

describe('computeMetrics', () => {
  it('handles 0 trades cleanly', () => {
    const m = computeMetrics([], 1000);
    expect(m.tradeCount).toBe(0);
    expect(m.profitFactor).toBe(0);
    expect(m.winRate).toBe(0);
    expect(m.maxDrawdownPctFixed).toBe(0);
    expect(m.maxDrawdownPctPeak).toBe(0);
    expect(m.sqn).toBe(0);
    expect(m.equityCurveFixed).toHaveLength(1);
  });

  it('returns profitFactor === Infinity when all trades are wins', () => {
    const trades = [makeTrade('1', 100), makeTrade('2', 200), makeTrade('3', 50)];
    const m = computeMetrics(trades, 1000);
    expect(m.profitFactor).toBe(Infinity);
    expect(m.winRate).toBe(1);
    expect(m.maxDrawdownUsd).toBe(0);
    expect(m.streaks.maxWinStreak).toBe(3);
    expect(m.streaks.maxLossStreak).toBe(0);
  });

  it('handles all losses accurately', () => {
    const trades = [makeTrade('1', -100), makeTrade('2', -150)];
    const m = computeMetrics(trades, 1000);
    expect(m.profitFactor).toBe(0);
    expect(m.winRate).toBe(0);
    expect(m.totalPnlUsd).toBe(-250);
    expect(m.maxDrawdownUsd).toBe(250);
    expect(m.maxDrawdownPctFixed).toBeCloseTo(25);
    expect(m.maxDrawdownPctPeak).toBeCloseTo(25);
    expect(m.streaks.maxLossStreak).toBe(2);
    expect(m.streaks.lossStreakDistribution[2]).toBe(1);
  });

  it('handles extreme single loss and distinguishes fixed vs peak drawdown', () => {
    const trades = [
      makeTrade('1', 1000), // equity 2000 (new peak)
      makeTrade('2', -1200), // equity 800 -> ddUsd = 1200 -> fixed 120%, peak 60%
    ];
    const m = computeMetrics(trades, 1000);
    expect(m.maxDrawdownUsd).toBeCloseTo(1200);
    expect(m.maxDrawdownPctFixed).toBeCloseTo(120);
    expect(m.maxDrawdownPctPeak).toBeCloseTo(60);
    expect(m.maxUnderwaterTrades).toBe(1);
  });

  it('computes long/short splits and sample dataset metrics cleanly', () => {
    const sample = getSampleTrades();
    expect(sample).toHaveLength(120);
    const m = computeMetrics(sample, SAMPLE_INITIAL_CAPITAL);
    expect(m.longMetrics.count + m.shortMetrics.count).toBe(120);
    expect(m.longMetrics.pnlUsd + m.shortMetrics.pnlUsd).toBeCloseTo(m.totalPnlUsd, 5);
    expect(m.expectancyR).not.toBeNull();
    expect(Number.isFinite(m.sqn)).toBe(true);
  });
});

describe('computeWalkForward', () => {
  it('handles < 4 trades gracefully', () => {
    const wf = computeWalkForward([makeTrade('1', 100), makeTrade('2', -50)], 0.6, 1000);
    expect(wf.status).toBe('WATCH');
    expect(wf.oos.count).toBe(0);
    expect(wf.edgeDriftScore).toBe(50);
  });

  it('flags severe IS -> OOS deterioration as OVERFIT RISK', () => {
    const trades = [
      makeTrade('1', 200),
      makeTrade('2', 180),
      makeTrade('3', 220),
      makeTrade('4', 150),
      makeTrade('5', 190),
      makeTrade('6', 210),
      makeTrade('7', -160),
      makeTrade('8', -190),
      makeTrade('9', -150),
      makeTrade('10', -200),
    ];
    const wf = computeWalkForward(trades, 0.6, 1000);
    expect(wf.is.count).toBe(6);
    expect(wf.oos.count).toBe(4);
    expect(wf.status).toBe('OVERFIT RISK');
    expect(wf.edgeDriftScore).toBeGreaterThanOrEqual(65);
  });

  it('classifies stable IS and OOS as HEALTHY', () => {
    const trades = Array.from({ length: 10 }, (_, i) =>
      makeTrade(String(i + 1), i % 2 === 0 ? 120 : -50),
    );
    const wf = computeWalkForward(trades, 0.6, 1000);
    expect(wf.status).toBe('HEALTHY');
    expect(wf.edgeDriftScore).toBeLessThan(35);
  });
});

describe('computeStress', () => {
  it('computes Top-K drops, friction curve, breakeven bps, and luck flag', () => {
    const trades = [
      makeTrade('w-big', 900, { qtyOrNotional: 10_000, fundingUsd: -5 }),
      makeTrade('w-2', 50, { qtyOrNotional: 10_000, fundingUsd: -5 }),
      makeTrade('w-3', 40, { qtyOrNotional: 10_000, fundingUsd: -5 }),
      makeTrade('l-1', -60, { qtyOrNotional: 10_000, fundingUsd: -2 }),
      makeTrade('l-2', -70, { qtyOrNotional: 10_000, fundingUsd: -2 }),
      makeTrade('l-3', -60, { qtyOrNotional: 10_000, fundingUsd: -1 }),
    ];
    const s = computeStress(trades, 0, 1000);
    expect(s.topKDrops.map((d) => d.k)).toEqual([1, 3, 5]);
    expect(s.topKDrops[0].droppedTradeIds).toEqual(['w-big']);
    expect(s.topKDrops[0].totalPnlUsd).toBeCloseTo(-100);
    expect(s.luckDependencyFlag).toBe('HIGH');

    expect(s.frictionCurve.map((p) => p.extraBpsPerSide)).toEqual([
      0, 2, 4, 6, 8, 10, 12, 15, 20,
    ]);
    // 6 * 10000 notional = 60,000; round trip 2 * 10bps = 20bps -> cost = 120 USD
    const at10 = s.frictionCurve.find((p) => p.extraBpsPerSide === 10)!;
    expect(at10.adjustedPnlUsd).toBeCloseTo(800 - 120);
    expect(s.breakevenExtraBps).toBeCloseTo(800 / 12, 4);
    expect(s.fundingDragUsd).toBeCloseTo(-20);
    expect(s.adjustedFundingPnlUsd).toBeCloseTo(780);
  });
});

describe('runMonteCarlo', () => {
  it('is strictly reproducible with identical seeds', () => {
    const sample = getSampleTrades();
    const r1 = runMonteCarlo(sample, { runs: 500, seed: 12345, initialEquity: 10000 });
    const r2 = runMonteCarlo(sample, { runs: 500, seed: 12345, initialEquity: 10000 });
    expect(r1).toEqual(r2);
  });

  it('produces identical final equity across shuffle runs and bounded probabilities', () => {
    const trades = [
      makeTrade('1', 200),
      makeTrade('2', -100),
      makeTrade('3', 150),
      makeTrade('4', -80),
      makeTrade('5', 130),
    ];
    const shuffled = runMonteCarlo(trades, {
      runs: 400,
      mode: 'shuffle',
      seed: 99,
      initialEquity: 1000,
    });
    expect(shuffled.p5FinalEquity).toBeCloseTo(1300);
    expect(shuffled.medianFinalEquity).toBeCloseTo(1300);
    expect(shuffled.p95FinalEquity).toBeCloseTo(1300);
    expect(shuffled.ruinProbability).toBeGreaterThanOrEqual(0);
    expect(shuffled.ruinProbability).toBeLessThanOrEqual(1);
    expect(shuffled.targetProbability).toBeGreaterThanOrEqual(0);
    expect(shuffled.targetProbability).toBeLessThanOrEqual(1);
    expect(shuffled.bands.p5.length).toBe(shuffled.bands.steps.length);
    expect(shuffled.samplePath.length).toBe(shuffled.bands.steps.length);
  });

  it('executes 5,000 bootstrap runs on 120 trades quickly', () => {
    const sample = getSampleTrades();
    const start = Date.now();
    const res = runMonteCarlo(sample, {
      runs: 5000,
      mode: 'bootstrap',
      initialEquity: SAMPLE_INITIAL_CAPITAL,
      seed: 7,
    });
    const elapsedMs = Date.now() - start;
    expect(res.runs).toBe(5000);
    expect(res.p95FinalEquity).toBeGreaterThan(res.medianFinalEquity);
    expect(res.medianFinalEquity).toBeGreaterThan(res.p5FinalEquity);
    expect(elapsedMs).toBeLessThan(1500);
  });
});

describe('computeAttribution and computeKelly', () => {
  it('computes symbol, symbol x side, hold duration, and full 7x24 UTC heatmap', () => {
    const sample = getSampleTrades();
    const attr = computeAttribution(sample);
    expect(attr.heatmapUtc).toHaveLength(168);
    expect(attr.byHoldDuration.map((b) => b.key)).toEqual([
      '<15m',
      '15m-1h',
      '1h-4h',
      '4h-24h',
      '>24h',
    ]);
    const totalCount = attr.bySymbol.reduce((acc, b) => acc + b.count, 0);
    expect(totalCount).toBe(120);
    expect(attr.bestBucket).toBeDefined();
    expect(attr.worstBucket).toBeDefined();
    expect(attr.bestBucket!.pnlUsd).toBeGreaterThanOrEqual(attr.worstBucket!.pnlUsd);
  });

  it('computes Kelly fractions and liquidation buffer safely', () => {
    const positive = computeMetrics(
      [
        makeTrade('1', 200),
        makeTrade('2', 200),
        makeTrade('3', -100),
        makeTrade('4', -100),
      ],
      1000,
    );
    // p=0.5, q=0.5, b=2 -> f* = 0.5 - 0.5/2 = 0.25
    const k = computeKelly(positive, 10000, 2, 5);
    expect(k.fullKellyFraction).toBeCloseTo(0.25, 5);
    expect(k.halfKellyFraction).toBeCloseTo(0.125, 5);
    expect(k.quarterKellyFraction).toBeCloseTo(0.0625, 5);
    expect(k.suggestedRiskUsd).toBeCloseTo(625, 5);
    expect(k.suggestedNotionalUsd).toBeCloseTo(31250, 5);
    expect(k.estimatedLiqBufferPct).toBeCloseTo(19.5, 5);

    const losing = computeMetrics([makeTrade('1', -100), makeTrade('2', -50)], 1000);
    const kZero = computeKelly(losing, 10000, 2, 5);
    expect(kZero.fullKellyFraction).toBe(0);
    expect(kZero.suggestedRiskUsd).toBe(0);
  });
});
