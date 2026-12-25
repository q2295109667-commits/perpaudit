import type {
  MonteCarloMode,
  MonteCarloResult,
  NormalizedTrade,
} from './types';

export interface MonteCarloOptions {
  runs?: number;
  mode?: MonteCarloMode;
  initialEquity?: number;
  ruinThresholdPct?: number;
  targetReturnPct?: number;
  seed?: number;
}

/**
 * Fast deterministic Mulberry32 PRNG returning floats in [0, 1).
 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentileFromSorted(sorted: Float64Array, p: number): number {
  const n = sorted.length;
  if (n === 0) return 0;
  if (n === 1) return sorted[0];
  const idx = (p / 100) * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] * (1 - frac) + sorted[hi] * frac;
}

export function runMonteCarlo(
  trades: NormalizedTrade[],
  options: MonteCarloOptions = {},
): MonteCarloResult {
  const runs = Math.max(1, Math.min(20_000, Math.round(options.runs ?? 1000)));
  const mode: MonteCarloMode = options.mode === 'shuffle' ? 'shuffle' : 'bootstrap';
  const initialEquity = Math.max(1, options.initialEquity ?? 1000);
  const ruinThresholdPct = Math.max(0, Math.min(100, options.ruinThresholdPct ?? 30));
  const targetReturnPct = Math.max(0, options.targetReturnPct ?? 50);
  const seed = Math.round(options.seed ?? 42) >>> 0;

  const n = trades.length;
  if (n === 0) {
    return {
      runs,
      mode,
      seed,
      initialEquity,
      ruinThresholdPct,
      targetReturnPct,
      ruinProbability: 0,
      targetProbability: 0,
      medianFinalEquity: initialEquity,
      p5FinalEquity: initialEquity,
      p95FinalEquity: initialEquity,
      medianMaxDrawdownPct: 0,
      p95MaxDrawdownPct: 0,
      bands: {
        steps: [0],
        p5: [initialEquity],
        p50: [initialEquity],
        p95: [initialEquity],
      },
      samplePath: [initialEquity],
    };
  }

  const rng = mulberry32(seed);
  const basePnls = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    basePnls[i] = trades[i].pnlUsd;
  }

  // Downsample curve bands to at most 60 evenly spaced steps for speed & chart legibility
  const maxBandSteps = 60;
  const stepSet = new Set<number>([0, n]);
  if (n <= maxBandSteps) {
    for (let s = 1; s < n; s++) stepSet.add(s);
  } else {
    for (let k = 1; k < maxBandSteps; k++) {
      stepSet.add(Math.round((k / maxBandSteps) * n));
    }
  }
  const steps = Array.from(stepSet).sort((a, b) => a - b);
  const numSteps = steps.length;

  // Map stepIndex -> slot in flat band matrix (numSteps x runs)
  const stepToSlot = new Int32Array(n + 1).fill(-1);
  for (let s = 0; s < numSteps; s++) {
    stepToSlot[steps[s]] = s;
  }

  const bandMatrix = new Float64Array(numSteps * runs);
  const finalEquities = new Float64Array(runs);
  const maxDrawdowns = new Float64Array(runs);
  const samplePath = new Array<number>(numSteps);
  const shuffleWork = mode === 'shuffle' ? new Float64Array(n) : null;

  const ruinFloor = Math.max(0, initialEquity * (1 - ruinThresholdPct / 100));
  const targetCeiling = initialEquity * (1 + targetReturnPct / 100);

  let ruinHits = 0;
  let targetHits = 0;

  for (let r = 0; r < runs; r++) {
    let equity = initialEquity;
    let peak = initialEquity;
    let maxDdPct = 0;
    let ruined = equity <= ruinFloor;
    let hitTarget = equity >= targetCeiling;

    // Record step 0
    bandMatrix[r] = equity; // slot 0 * runs + r
    if (r === 0) samplePath[0] = equity;

    if (mode === 'shuffle' && shuffleWork) {
      shuffleWork.set(basePnls);
      // Fisher-Yates shuffle
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = shuffleWork[i];
        shuffleWork[i] = shuffleWork[j];
        shuffleWork[j] = tmp;
      }
      for (let i = 0; i < n; i++) {
        equity += shuffleWork[i];
        if (equity > peak) {
          peak = equity;
        } else if (peak > 0) {
          const dd = ((peak - equity) / peak) * 100;
          if (dd > maxDdPct) maxDdPct = dd;
        }
        if (equity <= ruinFloor) ruined = true;
        if (equity >= targetCeiling) hitTarget = true;

        const slot = stepToSlot[i + 1];
        if (slot !== -1) {
          bandMatrix[slot * runs + r] = equity;
          if (r === 0) samplePath[slot] = equity;
        }
      }
    } else {
      // Bootstrap with replacement
      for (let i = 0; i < n; i++) {
        const idx = Math.floor(rng() * n);
        equity += basePnls[idx];
        if (equity > peak) {
          peak = equity;
        } else if (peak > 0) {
          const dd = ((peak - equity) / peak) * 100;
          if (dd > maxDdPct) maxDdPct = dd;
        }
        if (equity <= ruinFloor) ruined = true;
        if (equity >= targetCeiling) hitTarget = true;

        const slot = stepToSlot[i + 1];
        if (slot !== -1) {
          bandMatrix[slot * runs + r] = equity;
          if (r === 0) samplePath[slot] = equity;
        }
      }
    }

    if (ruined) ruinHits++;
    if (hitTarget) targetHits++;
    finalEquities[r] = equity;
    maxDrawdowns[r] = Math.min(100, Math.max(0, maxDdPct));
  }

  finalEquities.sort();
  maxDrawdowns.sort();

  const p5 = new Array<number>(numSteps);
  const p50 = new Array<number>(numSteps);
  const p95 = new Array<number>(numSteps);
  const colScratch = new Float64Array(runs);

  for (let s = 0; s < numSteps; s++) {
    const offset = s * runs;
    colScratch.set(bandMatrix.subarray(offset, offset + runs));
    colScratch.sort();
    p5[s] = percentileFromSorted(colScratch, 5);
    p50[s] = percentileFromSorted(colScratch, 50);
    p95[s] = percentileFromSorted(colScratch, 95);
  }

  return {
    runs,
    mode,
    seed,
    initialEquity,
    ruinThresholdPct,
    targetReturnPct,
    ruinProbability: ruinHits / runs,
    targetProbability: targetHits / runs,
    medianFinalEquity: percentileFromSorted(finalEquities, 50),
    p5FinalEquity: percentileFromSorted(finalEquities, 5),
    p95FinalEquity: percentileFromSorted(finalEquities, 95),
    medianMaxDrawdownPct: percentileFromSorted(maxDrawdowns, 50),
    p95MaxDrawdownPct: percentileFromSorted(maxDrawdowns, 95),
    bands: {
      steps,
      p5,
      p50,
      p95,
    },
    samplePath,
  };
}
