import type { KellyResult, MetricsResult } from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function computeKelly(
  metrics: MetricsResult,
  initialCapital = 1000,
  avgStopDistancePct = 2.0,
  assumedLeverage = 5,
): KellyResult {
  const capital = Math.max(0, initialCapital);
  const stopPct = Math.max(0.1, avgStopDistancePct);
  const leverage = Math.max(1, assumedLeverage);

  // Conservative maintenance-margin-adjusted liquidation buffer for isolated margin
  const estimatedLiqBufferPct = Math.max(0, 100 / leverage - 0.5);

  if (metrics.tradeCount < 1) {
    return {
      fullKellyFraction: 0,
      halfKellyFraction: 0,
      quarterKellyFraction: 0,
      suggestedRiskUsd: 0,
      suggestedNotionalUsd: 0,
      estimatedLiqBufferPct,
      note: 'Import closed trades to estimate Kelly sizing bounds.',
    };
  }

  const p = clamp(metrics.winRate, 0, 1);
  const q = 1 - p;

  if (metrics.winCount === 0 || metrics.payoffRatio === 0) {
    return {
      fullKellyFraction: 0,
      halfKellyFraction: 0,
      quarterKellyFraction: 0,
      suggestedRiskUsd: 0,
      suggestedNotionalUsd: 0,
      estimatedLiqBufferPct,
      note: 'Negative or zero historical expectancy — Kelly recommends 0% risk exposure until positive edge is validated.',
    };
  }

  let rawKelly: number;
  if (!Number.isFinite(metrics.payoffRatio)) {
    // 100% win rate in sample — never suggest risking 100%; cap cautiously
    rawKelly = Math.min(0.2, p * 0.25);
  } else {
    // Classic binary/payoff Kelly: f* = p - q / b
    rawKelly = p - q / metrics.payoffRatio;
  }

  const fullKellyFraction = clamp(rawKelly, 0, 1);
  const halfKellyFraction = fullKellyFraction * 0.5;
  const quarterKellyFraction = fullKellyFraction * 0.25;

  const suggestedRiskUsd = capital * quarterKellyFraction;
  const suggestedNotionalUsd = suggestedRiskUsd / (stopPct / 100);

  let note: string;
  if (fullKellyFraction <= 0) {
    note =
      'Historical win rate and payoff imply negative edge. Kelly sizing advises 0% capital allocation.';
  } else if (stopPct >= estimatedLiqBufferPct) {
    note = `Warning: your ${stopPct.toFixed(1)}% stop distance exceeds the estimated ~${estimatedLiqBufferPct.toFixed(1)}% liquidation buffer at ${leverage}× leverage. Lower leverage or tighten stops.`;
  } else if (!Number.isFinite(metrics.payoffRatio)) {
    note =
      'Zero losses in sample inflate raw Kelly; capped conservatively. Gather more out-of-sample trades before increasing risk.';
  } else {
    note =
      'Quarter-Kelly is shown as a volatility-dampened heuristic to guard against estimation error and fat-tail drawdown risk. Statistical review only — not financial advice.';
  }

  return {
    fullKellyFraction,
    halfKellyFraction,
    quarterKellyFraction,
    suggestedRiskUsd,
    suggestedNotionalUsd,
    estimatedLiqBufferPct,
    note,
  };
}
