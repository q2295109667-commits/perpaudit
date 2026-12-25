import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Lock, Shield, Sparkles } from 'lucide-react';
import type { KellyResult, MonteCarloMode, MonteCarloResult } from '../engine/types';
import {
  FREE_MC_RUNS,
  PRO_MC_RUN_OPTIONS,
  PRO_PRICE_LABEL,
} from './constants';
import { formatPct, formatUsd } from './format';

interface MonteCarloSectionProps {
  monteCarlo: MonteCarloResult;
  kelly: KellyResult;
  mcRuns: number;
  onMcRunsChange: (runs: number) => void;
  mcMode: MonteCarloMode;
  onMcModeChange: (mode: MonteCarloMode) => void;
  isPro: boolean;
  onUnlock: () => void;
}

export const MonteCarloSection: React.FC<MonteCarloSectionProps> = ({
  monteCarlo,
  kelly,
  mcRuns,
  onMcRunsChange,
  mcMode,
  onMcModeChange,
  isPro,
  onUnlock,
}) => {
  const chartData = useMemo(
    () =>
      monteCarlo.bands.steps.map((step, i) => {
        const p5 = monteCarlo.bands.p5[i] ?? monteCarlo.initialEquity;
        const p50 = monteCarlo.bands.p50[i] ?? monteCarlo.initialEquity;
        const p95 = monteCarlo.bands.p95[i] ?? monteCarlo.initialEquity;
        return {
          step,
          p5: Number(p5.toFixed(2)),
          bandSpan: Number(Math.max(0, p95 - p5).toFixed(2)),
          p50: Number(p50.toFixed(2)),
          p95: Number(p95.toFixed(2)),
          sample: Number((monteCarlo.samplePath[i] ?? p50).toFixed(2)),
        };
      }),
    [monteCarlo],
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            3. Monte Carlo &amp; Kelly Risk
          </h2>
          <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
            {isPro ? `${monteCarlo.runs.toLocaleString()} runs` : `${FREE_MC_RUNS} run preview`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Toggle */}
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
            {(['bootstrap', 'shuffle'] as MonteCarloMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onMcModeChange(mode)}
                className={`rounded-md px-2.5 py-1 font-medium capitalize transition ${
                  mcMode === mode
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Runs selector */}
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => onMcRunsChange(FREE_MC_RUNS)}
              className={`rounded-md px-2.5 py-1 font-mono transition ${
                !isPro || mcRuns === FREE_MC_RUNS
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              100
            </button>
            {PRO_MC_RUN_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  if (!isPro) {
                    onUnlock();
                    return;
                  }
                  onMcRunsChange(opt);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-mono transition ${
                  isPro && mcRuns === opt
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {!isPro && <Lock className="h-2.5 w-2.5 text-slate-500" />}
                {opt.toLocaleString()}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Fan Confidence Chart */}
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-white">
                {isPro
                  ? 'P5 / P50 / P95 Equity Confidence Fan'
                  : 'Median Equity Path Preview (Free 100 Runs)'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Seed #{monteCarlo.seed} · {monteCarlo.mode === 'bootstrap' ? 'Resampled with replacement' : 'Order permutation'}
              </p>
            </div>
            {!isPro && (
              <button
                type="button"
                onClick={onUnlock}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Sparkles className="h-3 w-3" />
                Unlock 5,000 runs + P5/P95 Bands
              </button>
            )}
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="step"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={{ stroke: '#334155' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                  labelFormatter={(step) => `Trade #${step}`}
                  formatter={(value: number, name: string) => {
                    if (name === 'bandSpan') return [null, null];
                    const labels: Record<string, string> = {
                      p5: 'P5 (Tail Downside)',
                      p50: 'P50 (Median)',
                      p95: 'P95 (Upside)',
                      sample: 'Sample Path',
                    };
                    return [formatUsd(value), labels[name] ?? name];
                  }}
                />
                <ReferenceLine y={monteCarlo.initialEquity} stroke="#475569" strokeDasharray="4 4" />
                {isPro && (
                  <>
                    <Area
                      type="monotone"
                      dataKey="p5"
                      stackId="fan"
                      stroke="#f43f5e"
                      strokeWidth={1.2}
                      strokeOpacity={0.7}
                      fill="transparent"
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="bandSpan"
                      stackId="fan"
                      stroke="#38bdf8"
                      strokeWidth={1.2}
                      strokeOpacity={0.7}
                      fill="#38bdf8"
                      fillOpacity={0.14}
                      isAnimationActive={false}
                    />
                  </>
                )}
                <Line
                  type="monotone"
                  dataKey="p50"
                  stroke="#10b981"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="sample"
                  stroke="#94a3b8"
                  strokeWidth={1.1}
                  strokeDasharray="3 3"
                  dot={false}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Probabilities & 1/4 Kelly Card */}
        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <h3 className="text-xs font-semibold text-white">Outcome Probabilities</h3>
            {isPro ? (
              <div className="mt-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">
                    Ruin Risk (&lt;-{monteCarlo.ruinThresholdPct}% DD)
                  </span>
                  <span className="font-mono font-bold text-rose-400 tabular-nums">
                    {formatPct(monteCarlo.ruinProbability * 100)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">
                    Target Hit (+{monteCarlo.targetReturnPct}%)
                  </span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {formatPct(monteCarlo.targetProbability * 100)}
                  </span>
                </div>
                <div className="border-t border-slate-800 pt-2 flex items-center justify-between">
                  <span className="text-slate-400">Median Final Equity</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {formatUsd(monteCarlo.medianFinalEquity)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">P5 / P95 Final</span>
                  <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                    {formatUsd(monteCarlo.p5FinalEquity)} / {formatUsd(monteCarlo.p95FinalEquity)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Median / P95 Max DD</span>
                  <span className="font-mono text-[11px] text-rose-300 tabular-nums">
                    -{formatPct(Math.abs(monteCarlo.medianMaxDrawdownPct))} / -
                    {formatPct(Math.abs(monteCarlo.p95MaxDrawdownPct))}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-center">
                <p className="text-[11px] text-slate-400">
                  Ruin &amp; target odds plus P5/P95 tail drawdowns require Pro.
                </p>
                <button
                  type="button"
                  onClick={onUnlock}
                  className="mt-2.5 inline-flex items-center gap-1 rounded-md bg-emerald-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Unlock Pro — {PRO_PRICE_LABEL}
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 rounded-xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Shield className="h-3.5 w-3.5 text-emerald-400" />
              Position Sizing · 1/4 Kelly
            </div>
            {isPro ? (
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Full / Half / ¼ Kelly</span>
                  <span className="font-mono text-[11px] text-slate-200 tabular-nums">
                    {formatPct(kelly.fullKellyFraction * 100)} /{' '}
                    {formatPct(kelly.halfKellyFraction * 100)} /{' '}
                    <strong className="text-emerald-400">
                      {formatPct(kelly.quarterKellyFraction * 100)}
                    </strong>
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Suggested Risk / Trade</span>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    {formatUsd(kelly.suggestedRiskUsd)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Suggested Notional</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {formatUsd(kelly.suggestedNotionalUsd)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-800 pt-2">
                  <span className="text-slate-400">Est. Liquidation Buffer</span>
                  <span className="font-mono font-semibold text-sky-300 tabular-nums">
                    {formatPct(kelly.estimatedLiqBufferPct)}
                  </span>
                </div>
                <p className="pt-1 text-[10px] leading-snug text-slate-500">{kelly.note}</p>
              </div>
            ) : (
              <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
                1/4 Kelly optimal risk sizing and estimated liquidation buffer unlock with Pro.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
