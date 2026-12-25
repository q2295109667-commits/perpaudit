import type { NormalizedTrade, TradeSide } from './types';

export const SAMPLE_INITIAL_CAPITAL = 10000;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SymbolSpec {
  symbol: string;
  basePrice: number;
  notionalMin: number;
  notionalMax: number;
  longBias: number;
}

const SYMBOLS: SymbolSpec[] = [
  { symbol: 'BTCUSDT', basePrice: 92400, notionalMin: 6000, notionalMax: 16000, longBias: 0.62 },
  { symbol: 'ETHUSDT', basePrice: 3180, notionalMin: 4000, notionalMax: 11000, longBias: 0.56 },
  { symbol: 'SOLUSDT', basePrice: 196, notionalMin: 2800, notionalMax: 8500, longBias: 0.60 },
  { symbol: 'ARBUSDT', basePrice: 0.84, notionalMin: 1800, notionalMax: 5200, longBias: 0.45 },
  { symbol: 'DOGEUSDT', basePrice: 0.34, notionalMin: 2000, notionalMax: 6000, longBias: 0.42 },
];

function generateSampleTrades(): NormalizedTrade[] {
  const rng = mulberry32(20260419);
  const trades: NormalizedTrade[] = [];

  // Span ~60 days ending mid-December 2026
  let cursor = Date.UTC(2026, 9, 20, 4, 0, 0);
  const totalTrades = 120;

  // Pick 3 explicit outlier win indices inside the first 85 trades
  const outlierIndices = new Set([18, 41, 67]);

  for (let i = 0; i < totalTrades; i++) {
    const isOos = i >= 72; // 60/40 split point
    const spec = SYMBOLS[Math.floor(rng() * SYMBOLS.length)];
    const side: TradeSide = rng() < spec.longBias ? 'long' : 'short';

    // Advance entry time 5h–18h so trades cover diverse UTC hours & weekdays
    cursor += Math.round((5 + rng() * 13) * 3_600_000);
    // Diverse hold durations across <15m, 15m-1h, 1h-4h, 4h-24h, >24h
    const holdPick = rng();
    let holdMs: number;
    if (holdPick < 0.14) holdMs = Math.round((6 + rng() * 8) * 60_000); // <15m
    else if (holdPick < 0.36) holdMs = Math.round((18 + rng() * 40) * 60_000); // 15m-1h
    else if (holdPick < 0.66) holdMs = Math.round((65 + rng() * 170) * 60_000); // 1h-4h
    else if (holdPick < 0.88) holdMs = Math.round((260 + rng() * 1100) * 60_000); // 4h-24h
    else holdMs = Math.round((1500 + rng() * 2000) * 60_000); // >24h

    const entryTime = cursor;
    const exitTime = entryTime + holdMs;

    const notional = Math.round(
      spec.notionalMin + rng() * (spec.notionalMax - spec.notionalMin),
    );
    const priceJitter = 1 + (rng() - 0.5) * 0.14;
    const entryPrice = Number((spec.basePrice * priceJitter).toFixed(spec.basePrice > 100 ? 1 : 4));

    // Slight realistic IS -> OOS drift (55% WR in IS, 46% WR in OOS)
    let winProb = isOos ? 0.45 : 0.55;
    if (spec.symbol === 'DOGEUSDT' && side === 'long') winProb -= 0.12;
    if (spec.symbol === 'BTCUSDT' && side === 'long') winProb += 0.08;

    let pnlUsd: number;
    if (outlierIndices.has(i)) {
      // Three realistic fat-tail trend wins that stress-test Top-K luck removal
      pnlUsd = Number((720 + rng() * 540).toFixed(2));
    } else if (rng() < winProb) {
      const pctGain = (isOos ? 0.011 : 0.016) + rng() * (isOos ? 0.025 : 0.032);
      pnlUsd = Number((notional * pctGain).toFixed(2));
    } else {
      const pctLoss = 0.010 + rng() * (isOos ? 0.021 : 0.017);
      pnlUsd = Number((-notional * pctLoss).toFixed(2));
    }

    const retPct = notional > 0 ? pnlUsd / notional : 0;
    const exitPriceRaw =
      side === 'long' ? entryPrice * (1 + retPct) : entryPrice * (1 - retPct);
    const exitPrice = Number(
      Math.max(0.0001, exitPriceRaw).toFixed(spec.basePrice > 100 ? 1 : 4),
    );

    // Taker ~4 bps per side round-trip = 8 bps on notional
    const feesUsd = Number(((notional * 0.0008) * (0.85 + rng() * 0.3)).toFixed(2));
    // Funding cost mostly negative on longs, slightly positive/negative on shorts
    const holdHours = holdMs / 3_600_000;
    const fundingRate = side === 'long' ? -0.00009 : 0.00004;
    const fundingUsd = Number(
      (notional * fundingRate * Math.max(0.25, holdHours / 8)).toFixed(2),
    );
    const unitRisk = Math.max(40, notional * 0.015);
    const rMultiple = Number((pnlUsd / unitRisk).toFixed(2));

    trades.push({
      id: `sample-${String(i + 1).padStart(3, '0')}`,
      symbol: spec.symbol,
      side,
      entryTime,
      exitTime,
      pnlUsd,
      feesUsd,
      qtyOrNotional: notional,
      entryPrice,
      exitPrice,
      fundingUsd,
      rMultiple,
    });
  }

  trades.sort((a, b) => a.exitTime - b.exitTime);
  return trades;
}

export const SAMPLE_TRADES: NormalizedTrade[] = generateSampleTrades();

export function getSampleTrades(): NormalizedTrade[] {
  return SAMPLE_TRADES.map((t) => ({ ...t }));
}
