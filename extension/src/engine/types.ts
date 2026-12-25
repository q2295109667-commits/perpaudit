export type ExchangeId =
  | 'okx'
  | 'binance'
  | 'bybit'
  | 'hyperliquid'
  | 'tradingview'
  | 'generic';

export type TradeSide = 'long' | 'short';

export interface NormalizedTrade {
  id: string;
  symbol: string;
  side: TradeSide;
  entryTime: number;
  exitTime: number;
  pnlUsd: number;
  feesUsd: number;
  qtyOrNotional: number;
  entryPrice?: number;
  exitPrice?: number;
  fundingUsd?: number;
  rMultiple?: number;
}

export interface ColumnMapping {
  symbol: string;
  side?: string;
  entryTime?: string;
  exitTime?: string;
  pnlUsd: string;
  feesUsd?: string;
  qtyOrNotional?: string;
  entryPrice?: string;
  exitPrice?: string;
  fundingUsd?: string;
  rMultiple?: string;
}

export interface ParsedCsvResult {
  exchange: ExchangeId;
  detectedLabel: string;
  trades: NormalizedTrade[];
  headers: string[];
  sampleRows: Record<string, string>[];
  warnings: string[];
  requiresMapping: boolean;
}

export interface EquityPoint {
  index: number;
  timestamp: number;
  equity: number;
  drawdownUsd: number;
  drawdownPct: number;
  peakEquity: number;
}

export interface StreakStats {
  maxWinStreak: number;
  maxLossStreak: number;
  currentStreak: number;
  currentStreakType: 'win' | 'loss' | 'flat';
  lossStreakDistribution: Record<number, number>;
}

export interface MetricsResult {
  tradeCount: number;
  totalPnlUsd: number;
  totalFeesUsd: number;
  totalFundingUsd: number;
  grossProfitUsd: number;
  grossLossUsd: number;
  winCount: number;
  lossCount: number;
  breakevenCount: number;
  winRate: number;
  profitFactor: number;
  avgWinUsd: number;
  avgLossUsd: number;
  expectancyUsd: number;
  expectancyR: number | null;
  payoffRatio: number;
  sqn: number;
  calmarRatio: number;
  maxDrawdownUsd: number;
  maxDrawdownPctFixed: number;
  maxDrawdownPctPeak: number;
  maxUnderwaterTrades: number;
  maxUnderwaterHours: number;
  longMetrics: {
    count: number;
    pnlUsd: number;
    winRate: number;
    profitFactor: number;
  };
  shortMetrics: {
    count: number;
    pnlUsd: number;
    winRate: number;
    profitFactor: number;
  };
  streaks: StreakStats;
  equityCurveFixed: EquityPoint[];
  equityCurvePeak: EquityPoint[];
  pnlDistribution: number[];
}

export type EdgeDriftStatus = 'HEALTHY' | 'WATCH' | 'OVERFIT RISK';

export interface PeriodMetrics {
  count: number;
  pnlUsd: number;
  winRate: number;
  profitFactor: number;
  expectancyUsd: number;
  maxDrawdownPct: number;
}

export interface WalkForwardResult {
  splitRatio: number;
  is: PeriodMetrics;
  oos: PeriodMetrics;
  pfDecayPct: number;
  expectancyDecayPct: number;
  winRateDriftPct: number;
  edgeDriftScore: number;
  status: EdgeDriftStatus;
  summary: string;
}

export interface TopKDropResult {
  k: number;
  totalPnlUsd: number;
  profitFactor: number;
  pnlRetentionPct: number;
  droppedTradeIds: string[];
}

export interface FrictionPoint {
  extraBpsPerSide: number;
  adjustedPnlUsd: number;
  profitFactor: number;
  expectancyUsd: number;
}

export interface StressResult {
  topKDrops: TopKDropResult[];
  frictionCurve: FrictionPoint[];
  breakevenExtraBps: number | null;
  fundingDragUsd: number;
  adjustedFundingPnlUsd: number;
  luckDependencyFlag: 'LOW' | 'MODERATE' | 'HIGH';
}

export type MonteCarloMode = 'bootstrap' | 'shuffle';

export interface MonteCarloBands {
  steps: number[];
  p5: number[];
  p50: number[];
  p95: number[];
}

export interface MonteCarloResult {
  runs: number;
  mode: MonteCarloMode;
  seed: number;
  initialEquity: number;
  ruinThresholdPct: number;
  targetReturnPct: number;
  ruinProbability: number;
  targetProbability: number;
  medianFinalEquity: number;
  p5FinalEquity: number;
  p95FinalEquity: number;
  medianMaxDrawdownPct: number;
  p95MaxDrawdownPct: number;
  bands: MonteCarloBands;
  samplePath: number[];
}

export interface BucketStats {
  key: string;
  count: number;
  pnlUsd: number;
  winRate: number;
  profitFactor: number;
  avgPnlUsd: number;
}

export interface HeatmapCell {
  weekday: number;
  hour: number;
  count: number;
  pnlUsd: number;
  winRate: number;
}

export interface AttributionResult {
  bySymbol: BucketStats[];
  bySymbolSide: BucketStats[];
  byHoldDuration: BucketStats[];
  heatmapUtc: HeatmapCell[];
  bestBucket?: BucketStats;
  worstBucket?: BucketStats;
}

export interface KellyResult {
  fullKellyFraction: number;
  halfKellyFraction: number;
  quarterKellyFraction: number;
  suggestedRiskUsd: number;
  suggestedNotionalUsd: number;
  estimatedLiqBufferPct: number;
  note: string;
}

export interface LicensePayload {
  v: number;
  tier: 'pro';
  chain: number;
  tx: string;
  wallet: string;
  iat: number;
}

export interface LicenseCheckResult {
  valid: boolean;
  payload?: LicensePayload;
  error?: string;
}
