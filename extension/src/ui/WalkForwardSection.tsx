import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Gauge, ShieldAlert, TrendingDown } from 'lucide-react';
import type { StressResult, WalkForwardResult } from '../engine/types';
import {
  formatPct,
  formatProfitFactor,
  formatUsd,
  pfTone,
  pnlTone,
} from './format';
import { ProGate } from './ProGate';

interface WalkForwardSectionProps {
  walkForward: WalkForwardResult;
  stress: StressResult;
  splitRatio: number;
  onSplitRatioChange: (ratio: number) => void;
  extraBps: number;
  onExtraBpsChange: (bps: number) => void;
  isPro: boolean;
  onUnlock: () => void;
}

export const WalkForwardSection: React.FC<WalkForwardSectionProps> = ({
  walkForward,
  stress,
  splitRatio,
  onSplitRatioChange,
  extraBps,
  onExtraBpsChange,
  isPro,
  onUnlock,
}) => {
  const statusStyles =
    walkForward.status === 'HEALTHY'
      ? {
          badge: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
          bar: 'bg-emerald-500',
          Icon: CheckCircle2,
        }
      : walkForward.status === 'WATCH'
        ? {
            badge: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
            bar: 'bg-amber-400',
            Icon: AlertTriangle,
          }
        : {
            badge: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
            bar: 'bg-rose-500',
            Icon: ShieldAlert,
          };
  const StatusIcon = statusStyles.Icon;

  const activeFrictionPoint =
    stress.frictionCurve.reduce((closest, cur) =>
      Math.abs(cur.extraBpsPerSide - extraBps) < Math.abs(closest.extraBpsPerSide - extraBps)
        ? cur
        : closest,
    stress.frictionCurve[0]);

  const luckTone =
    stress.luckDependencyFlag === 'LOW'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : stress.luckDependencyFlag === 'MODERATE'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

  const proStressContent = (
    <div className="space-y-4 p-4">
      {/* Edge Drift Score Gauge + Top K drops */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Edge Drift Risk Score</span>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusStyles.badge}`}>
              <StatusIcon className="h-3 w-3" />
              {walkForward.status}
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-white">
              {Math.round(walkForward.edgeDriftScore)}
            </span>
            <span className="text-xs text-slate-400">/ 100 risk</span>
          </div>
          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full transition-all ${statusStyles.bar}`}
              style={{ width: `${Math.min(100, Math.max(0, walkForward.edgeDriftScore))}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-500">
            <span>0 Healthy</span>
            <span>40 Watch</span>
            <span>70+ Overfit</span>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-400">
            {walkForward.summary}
          </p>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-white">
                Top Lucky-Trade Removal (Outlier Fragility)
              </h4>
              <p className="text-[11px] text-slate-400">
                Tests how much profit survives if your biggest winners never happened.
              </p>
            </div>
            <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${luckTone}`}>
              Luck Dependency: {stress.luckDependencyFlag}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {stress.topKDrops.map((drop) => (
              <div
                key={drop.k}
                className="rounded-lg border border-slate-800 bg-slate-900/80 p-3"
              >
                <div className="text-[11px] font-medium text-slate-400">
                  Without Top {drop.k} Trade{drop.k > 1 ? 's' : ''}
                </div>
                <div className={`mt-1 font-mono text-base font-bold tabular-nums ${pnlTone(drop.totalPnlUsd)}`}>
                  {formatUsd(drop.totalPnlUsd, { signed: true })}
                </div>
                <div className="mt-1 flex items-center justify-between font-mono text-[11px] tabular-nums">
                  <span className={pfTone(drop.profitFactor)}>
                    PF {formatProfitFactor(drop.profitFactor)}
                  </span>
                  <span className="text-slate-400">
                    {formatPct(drop.pnlRetentionPct)} kept
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 border-t border-slate-800 pt-2.5 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Funding drag:{' '}
                <span className="font-mono text-slate-200 tabular-nums">
                  {formatUsd(stress.fundingDragUsd, { signed: true })}
                </span>
              </span>
              <span>
                PnL after funding:{' '}
                <span className={`font-mono tabular-nums ${pnlTone(stress.adjustedFundingPnlUsd)}`}>
                  {formatUsd(stress.adjustedFundingPnlUsd, { signed: true })}
                </span>
              </span>
            </div>
            <p className="mt-1 text-[10px] text-slate-500">
              Only add if your CSV&apos;s realized PnL excludes funding fees.
            </p>
          </div>
        </div>
      </div>

      {/* Extra Slippage & Fee Friction Slider + Curve */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-800 bg-slate-950/70 p-4 lg:grid-cols-3">
        <div className="flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <TrendingDown className="h-3.5 w-3.5 text-amber-400" />
              Extra Slippage / Fee Stress
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Adds extra friction per side ({extraBps * 2} bps round-trip) scaled by notional size.
            </p>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-slate-400">Extra bps / side</span>
              <span className="font-mono font-bold text-amber-300 tabular-nums">
                +{extraBps} bps
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={20}
              step={1}
              value={extraBps}
              onChange={(e) => onExtraBpsChange(Number(e.target.value))}
              className="quant-slider w-full"
            />
            <div className="mt-1 flex justify-between font-mono text-[9px] text-slate-500">
              <span>0 bps</span>
              <span>10 bps</span>
              <span>20 bps</span>
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Stressed PnL</span>
              <span className={`font-mono font-semibold tabular-nums ${pnlTone(activeFrictionPoint?.adjustedPnlUsd ?? 0)}`}>
                {formatUsd(activeFrictionPoint?.adjustedPnlUsd ?? 0, { signed: true })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Stressed PF</span>
              <span className={`font-mono font-semibold tabular-nums ${pfTone(activeFrictionPoint?.profitFactor ?? 0)}`}>
                {formatProfitFactor(activeFrictionPoint?.profitFactor ?? 0)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-800 pt-1.5">
              <span className="text-slate-400">Breakeven Extra</span>
              <span className="font-mono font-semibold text-amber-300 tabular-nums">
                {stress.breakevenExtraBps === null
                  ? '> 20 bps'
                  : `${stress.breakevenExtraBps.toFixed(1)} bps/side`}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <div className="mb-2 text-[11px] font-medium text-slate-300">
            PnL Sensitivity Curve (0–20 bps extra friction per side)
          </div>
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={stress.frictionCurve} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="extraBpsPerSide"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={{ stroke: '#334155' }}
                  tickLine={false}
                  tickFormatter={(v) => `${v}bp`}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={58}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 8, fontSize: 11 }}
                  labelFormatter={(v) => `+${v} bps/side (${Number(v) * 2} bps RT)`}
                  formatter={(value: number, name: string) => [
                    name === 'adjustedPnlUsd' ? formatUsd(value, { signed: true }) : formatProfitFactor(value),
                    name === 'adjustedPnlUsd' ? 'Adjusted PnL' : 'Profit Factor',
                  ]}
                />
                <ReferenceLine y={0} stroke="#f43f5e" strokeDasharray="4 4" />
                <ReferenceLine x={extraBps} stroke="#f59e0b" strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="adjustedPnlUsd"
                  stroke="#f59e0b"
                  strokeWidth={2.2}
                  dot={{ r: 3, fill: '#f59e0b' }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Gauge className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            2. Walk-Forward &amp; Stress Test
          </h2>
        </div>

        {/* IS/OOS Split Slider */}
        <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5">
          <span className="text-[11px] text-slate-400">IS / OOS Split</span>
          <input
            type="range"
            min={40}
            max={80}
            step={5}
            value={Math.round(splitRatio * 100)}
            onChange={(e) => onSplitRatioChange(Number(e.target.value) / 100)}
            className="quant-slider w-24"
          />
          <span className="font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
            {Math.round(splitRatio * 100)}% / {100 - Math.round(splitRatio * 100)}%
          </span>
        </div>
      </div>

      {/* Free basic IS vs OOS comparison */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">
              In-Sample (IS) · First {Math.round(splitRatio * 100)}%
            </span>
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {walkForward.is.count} trades
            </span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
            <div>
              <div className="text-[10px] text-slate-400">PnL</div>
              <div className={`font-mono font-semibold tabular-nums ${pnlTone(walkForward.is.pnlUsd)}`}>
                {formatUsd(walkForward.is.pnlUsd, { signed: true, decimals: 0 })}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">PF</div>
              <div className={`font-mono font-semibold tabular-nums ${pfTone(walkForward.is.profitFactor)}`}>
                {formatProfitFactor(walkForward.is.profitFactor)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Win Rate</div>
              <div className="font-mono font-semibold text-white tabular-nums">
                {formatPct(walkForward.is.winRate * 100)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Max DD</div>
              <div className="font-mono font-semibold text-rose-400 tabular-nums">
                -{formatPct(Math.abs(walkForward.is.maxDrawdownPct))}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">
              Out-of-Sample (OOS) · Last {100 - Math.round(splitRatio * 100)}%
            </span>
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] text-slate-300">
              {walkForward.oos.count} trades
            </span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
            <div>
              <div className="text-[10px] text-slate-400">PnL</div>
              <div className={`font-mono font-semibold tabular-nums ${pnlTone(walkForward.oos.pnlUsd)}`}>
                {formatUsd(walkForward.oos.pnlUsd, { signed: true, decimals: 0 })}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">PF</div>
              <div className={`font-mono font-semibold tabular-nums ${pfTone(walkForward.oos.profitFactor)}`}>
                {formatProfitFactor(walkForward.oos.profitFactor)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Win Rate</div>
              <div className="font-mono font-semibold text-white tabular-nums">
                {formatPct(walkForward.oos.winRate * 100)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Max DD</div>
              <div className="font-mono font-semibold text-rose-400 tabular-nums">
                -{formatPct(Math.abs(walkForward.oos.maxDrawdownPct))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pro Edge Drift Score, Outlier Drops, Slippage Curve */}
      {isPro ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900">{proStressContent}</div>
      ) : (
        <ProGate
          title="Unlock Overfitting Score & Slippage Stress Suite"
          description="Reveal the 0–100 Edge Drift overfitting score, Top 1/3/5 lucky-trade removal, and real-time 0–20 bps friction stress test."
          onUnlock={onUnlock}
        >
          {proStressContent}
        </ProGate>
      )}
    </section>
  );
};
