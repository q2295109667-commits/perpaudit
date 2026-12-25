import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, BarChart3, TrendingUp } from 'lucide-react';
import type { MetricsResult } from '../engine/types';
import {
  formatDateShort,
  formatDurationHours,
  formatNumber,
  formatPct,
  formatProfitFactor,
  formatUsd,
  pfTone,
  pnlTone,
} from './format';
import { ProGate } from './ProGate';

interface OverviewSectionProps {
  metrics: MetricsResult;
  initialCapital: number;
  ddMode: 'fixed' | 'peak';
  isPro: boolean;
  onUnlock: () => void;
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  metrics,
  initialCapital,
  ddMode,
  isPro,
  onUnlock,
}) => {
  const curve = ddMode === 'fixed' ? metrics.equityCurveFixed : metrics.equityCurvePeak;
  const maxDdPct =
    ddMode === 'fixed' ? metrics.maxDrawdownPctFixed : metrics.maxDrawdownPctPeak;
  const returnPct =
    initialCapital > 0 ? (metrics.totalPnlUsd / initialCapital) * 100 : 0;

  const chartData = useMemo(
    () =>
      curve.map((pt) => ({
        idx: pt.index,
        date: formatDateShort(pt.timestamp),
        equity: Number(pt.equity.toFixed(2)),
        drawdownPct: Number((-Math.abs(pt.drawdownPct)).toFixed(2)),
        drawdownUsd: Number((-Math.abs(pt.drawdownUsd)).toFixed(2)),
      })),
    [curve],
  );

  // Build histogram bins for Pro PnL distribution
  const histData = useMemo(() => {
    const vals = metrics.pnlDistribution;
    if (!vals.length) return [];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const bins = Math.min(18, Math.max(8, Math.ceil(Math.sqrt(vals.length))));
    const span = max - min || 1;
    const width = span / bins;
    const counts = Array.from({ length: bins }, (_, i) => {
      const start = min + i * width;
      const end = start + width;
      return {
        label: formatUsd(start + width / 2, { decimals: 0 }),
        mid: start + width / 2,
        count: 0,
        range: `${formatUsd(start, { decimals: 0 })} to ${formatUsd(end, { decimals: 0 })}`,
      };
    });
    for (const v of vals) {
      let idx = Math.floor((v - min) / width);
      if (idx >= bins) idx = bins - 1;
      if (idx < 0) idx = 0;
      counts[idx].count += 1;
    }
    return counts;
  }, [metrics.pnlDistribution]);

  const streakEntries = useMemo(
    () =>
      Object.entries(metrics.streaks.lossStreakDistribution)
        .map(([len, freq]) => ({ len: Number(len), freq }))
        .sort((a, b) => a.len - b.len),
    [metrics.streaks.lossStreakDistribution],
  );

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            1. Overview &amp; Equity Curve
          </h2>
        </div>
        <span className="text-[11px] text-slate-400">
          Drawdown mode:{' '}
          <span className="font-medium text-slate-200">
            {ddMode === 'fixed' ? 'Fixed Initial Capital' : 'Peak Equity (High-Water)'}
          </span>
        </span>
      </div>

      {/* Core KPI Strip (Free + Pro) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-[11px] font-medium text-slate-400">Net PnL</div>
          <div className={`mt-1 font-mono text-lg font-bold tabular-nums ${pnlTone(metrics.totalPnlUsd)}`}>
            {formatUsd(metrics.totalPnlUsd, { signed: true })}
          </div>
          <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${pnlTone(returnPct)}`}>
            {formatPct(returnPct, { signed: true })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-[11px] font-medium text-slate-400">Profit Factor</div>
          <div className={`mt-1 font-mono text-lg font-bold tabular-nums ${pfTone(metrics.profitFactor)}`}>
            {formatProfitFactor(metrics.profitFactor)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {metrics.tradeCount} trades
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-[11px] font-medium text-slate-400">Win Rate</div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
            {formatPct(metrics.winRate * 100)}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {metrics.winCount}W · {metrics.lossCount}L · {metrics.breakevenCount}B
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-[11px] font-medium text-slate-400">Max Drawdown</div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-400">
            -{formatPct(Math.abs(maxDdPct))}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            -{formatUsd(Math.abs(metrics.maxDrawdownUsd))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-[11px] font-medium text-slate-400">Expectancy / Trade</div>
          <div className={`mt-1 font-mono text-lg font-bold tabular-nums ${pnlTone(metrics.expectancyUsd)}`}>
            {formatUsd(metrics.expectancyUsd, { signed: true })}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {metrics.expectancyR !== null ? `${formatNumber(metrics.expectancyR, 2)}R avg` : 'Fees incl.'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-[11px] font-medium text-slate-400">Fees &amp; Funding</div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-300">
            {formatUsd(metrics.totalFeesUsd)}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            Funding {formatUsd(metrics.totalFundingUsd, { signed: true })}
          </div>
        </div>
      </div>

      {/* Equity & Drawdown Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-white">Cumulative Equity Curve</h3>
              <p className="text-[11px] text-slate-400">
                Starting capital {formatUsd(initialCapital)} → Ending{' '}
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatUsd(initialCapital + metrics.totalPnlUsd)}
                </span>
              </p>
            </div>
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={{ stroke: '#334155' }}
                  tickLine={false}
                  minTickGap={24}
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
                  formatter={(value: number) => [formatUsd(value), 'Equity']}
                  labelFormatter={(lbl, payload) => {
                    const idx = payload?.[0]?.payload?.idx;
                    return idx !== undefined ? `Trade #${idx} · ${lbl}` : String(lbl);
                  }}
                />
                <ReferenceLine y={initialCapital} stroke="#475569" strokeDasharray="4 4" />
                <Area
                  type="monotone"
                  dataKey="equity"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#eqFill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Long / Short Split Card */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div>
            <h3 className="text-xs font-semibold text-white">Long vs Short Split</h3>
            <p className="text-[11px] text-slate-400">Directional edge breakdown</p>
          </div>

          <div className="space-y-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Longs
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {metrics.longMetrics.count} trades
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`font-mono text-base font-bold tabular-nums ${pnlTone(metrics.longMetrics.pnlUsd)}`}>
                  {formatUsd(metrics.longMetrics.pnlUsd, { signed: true })}
                </span>
                <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                  WR {formatPct(metrics.longMetrics.winRate * 100)} · PF{' '}
                  {formatProfitFactor(metrics.longMetrics.profitFactor)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-400">
                  <ArrowDownRight className="h-3.5 w-3.5" />
                  Shorts
                </span>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  {metrics.shortMetrics.count} trades
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`font-mono text-base font-bold tabular-nums ${pnlTone(metrics.shortMetrics.pnlUsd)}`}>
                  {formatUsd(metrics.shortMetrics.pnlUsd, { signed: true })}
                </span>
                <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                  WR {formatPct(metrics.shortMetrics.winRate * 100)} · PF{' '}
                  {formatProfitFactor(metrics.shortMetrics.profitFactor)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-800 pt-2.5 text-[11px]">
            <span className="text-slate-400">Gross Profit / Loss</span>
            <span className="font-mono tabular-nums text-slate-200">
              <span className="text-emerald-400">{formatUsd(metrics.grossProfitUsd)}</span>
              {' / '}
              <span className="text-rose-400">-{formatUsd(Math.abs(metrics.grossLossUsd))}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Drawdown Curve */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-white">Underwater Drawdown Curve (%)</h3>
          <span className="font-mono text-[11px] text-rose-400 tabular-nums">
            Worst: -{formatPct(Math.abs(maxDdPct))}
          </span>
        </div>
        <div className="h-[150px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="ddFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.04} />
                  <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.38} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: '#64748b', fontSize: 10 }}
                axisLine={{ stroke: '#334155' }}
                tickLine={false}
                minTickGap={24}
              />
              <YAxis
                tick={{ fill: '#64748b', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                width={52}
                tickFormatter={(v) => `${v}%`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#334155',
                  borderRadius: 8,
                  fontSize: 11,
                }}
                formatter={(value: number) => [`${value}%`, 'Drawdown']}
              />
              <ReferenceLine y={0} stroke="#475569" />
              <Area
                type="monotone"
                dataKey="drawdownPct"
                stroke="#f43f5e"
                strokeWidth={1.6}
                fill="url(#ddFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Pro Quantitative Diagnostics */}
      {(() => {
        const proContent = (
          <div className="space-y-4 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-emerald-400" />
                <h3 className="text-xs font-semibold text-white">
                  Pro Quantitative Diagnostics · SQN, Calmar, Streaks &amp; PnL Distribution
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[10px] text-slate-400">SQN Score</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-white">
                  {formatNumber(metrics.sqn, 2)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[10px] text-slate-400">Calmar Ratio</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-white">
                  {metrics.calmarRatio === Infinity ? '∞' : formatNumber(metrics.calmarRatio, 2)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[10px] text-slate-400">Payoff Ratio</div>
                <div className="mt-1 font-mono text-base font-bold tabular-nums text-white">
                  {metrics.payoffRatio === Infinity ? '∞' : formatNumber(metrics.payoffRatio, 2)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[10px] text-slate-400">Avg Win / Avg Loss</div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-200">
                  <span className="text-emerald-400">{formatUsd(metrics.avgWinUsd, { decimals: 0 })}</span>
                  {' / '}
                  <span className="text-rose-400">-{formatUsd(Math.abs(metrics.avgLossUsd), { decimals: 0 })}</span>
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[10px] text-slate-400">Max Underwater</div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-amber-300">
                  {metrics.maxUnderwaterTrades} trades · {formatDurationHours(metrics.maxUnderwaterHours)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="text-[10px] text-slate-400">Max Win / Loss Streak</div>
                <div className="mt-1 font-mono text-xs font-semibold tabular-nums text-slate-200">
                  <span className="text-emerald-400">{metrics.streaks.maxWinStreak}W</span>
                  {' / '}
                  <span className="text-rose-400">{metrics.streaks.maxLossStreak}L</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 lg:col-span-2">
                <div className="mb-2 text-[11px] font-medium text-slate-300">
                  Trade PnL Histogram
                </div>
                <div className="h-[170px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={histData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                      <XAxis dataKey="label" tick={{ fill: '#64748b', fontSize: 9 }} tickLine={false} axisLine={{ stroke: '#334155' }} />
                      <YAxis tick={{ fill: '#64748b', fontSize: 10 }} tickLine={false} axisLine={false} width={30} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, fontSize: 11 }}
                        labelFormatter={(_, p) => p?.[0]?.payload?.range ?? ''}
                        formatter={(v: number) => [v, 'Trades']}
                      />
                      <Bar dataKey="count" radius={[3, 3, 0, 0]} isAnimationActive={false}>
                        {histData.map((entry, i) => (
                          <Cell key={i} fill={entry.mid >= 0 ? '#10b981' : '#f43f5e'} fillOpacity={0.82} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <div className="mb-2 text-[11px] font-medium text-slate-300">
                  Consecutive Loss Streak Distribution
                </div>
                <div className="space-y-1.5 pt-1">
                  {streakEntries.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">No losing streaks recorded</div>
                  ) : (
                    streakEntries.map(({ len, freq }) => {
                      const maxFreq = Math.max(...streakEntries.map((s) => s.freq), 1);
                      return (
                        <div key={len} className="flex items-center gap-2 text-[11px]">
                          <span className="w-10 font-mono text-slate-400 tabular-nums">{len}L</span>
                          <div className="h-4 flex-1 overflow-hidden rounded bg-slate-900">
                            <div
                              className="h-full rounded bg-rose-500/75"
                              style={{ width: `${(freq / maxFreq) * 100}%` }}
                            />
                          </div>
                          <span className="w-8 text-right font-mono text-slate-300 tabular-nums">
                            {freq}×
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        );

        return isPro ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900">{proContent}</div>
        ) : (
          <ProGate
            title="Unlock Full Quantitative Diagnostics"
            description="Inspect SQN, Calmar, Payoff Ratio, max underwater duration, loss-streak distribution, and PnL histogram."
            onUnlock={onUnlock}
            compact
          >
            {proContent}
          </ProGate>
        );
      })()}
    </section>
  );
};
