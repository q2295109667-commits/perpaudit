import React, { useMemo, useState } from 'react';
import {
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
import { Clock, Layers } from 'lucide-react';
import type { AttributionResult, HeatmapCell } from '../engine/types';
import {
  formatPct,
  formatProfitFactor,
  formatUsd,
  pfTone,
  pnlTone,
} from './format';
import { ProGate } from './ProGate';

interface AttributionSectionProps {
  attribution: AttributionResult;
  isPro: boolean;
  onUnlock: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 24 }, (_, i) => i);

export const AttributionSection: React.FC<AttributionSectionProps> = ({
  attribution,
  isPro,
  onUnlock,
}) => {
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);

  const { cellMap, maxAbsPnl } = useMemo(() => {
    const map = new Map<string, HeatmapCell>();
    let maxAbs = 0;
    for (const c of attribution.heatmapUtc) {
      map.set(`${c.weekday}-${c.hour}`, c);
      if (Math.abs(c.pnlUsd) > maxAbs) maxAbs = Math.abs(c.pnlUsd);
    }
    return { cellMap: map, maxAbsPnl: maxAbs || 1 };
  }, [attribution.heatmapUtc]);

  const cellStyle = (cell?: HeatmapCell): React.CSSProperties => {
    if (!cell || cell.count === 0) {
      return { backgroundColor: 'rgba(30, 41, 59, 0.45)' };
    }
    const intensity = Math.min(1, Math.max(0.18, Math.abs(cell.pnlUsd) / maxAbsPnl));
    if (cell.pnlUsd >= 0) {
      return { backgroundColor: `rgba(16, 185, 129, ${(intensity * 0.85).toFixed(2)})` };
    }
    return { backgroundColor: `rgba(244, 63, 94, ${(intensity * 0.85).toFixed(2)})` };
  };

  const content = (
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Symbol x Side Matrix Table */}
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-white">Symbol × Side Attribution Matrix</h3>
              <p className="text-[11px] text-slate-400">
                Pinpoint which contracts and directions drive real profit vs bleed.
              </p>
            </div>
            {attribution.bestBucket && (
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                Best: {attribution.bestBucket.key}
              </span>
            )}
          </div>

          <div className="max-h-[260px] overflow-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-800 bg-slate-900 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Bucket</th>
                  <th className="px-3 py-2 text-right font-medium">Trades</th>
                  <th className="px-3 py-2 text-right font-medium">Net PnL</th>
                  <th className="px-3 py-2 text-right font-medium">Win Rate</th>
                  <th className="px-3 py-2 text-right font-medium">PF</th>
                  <th className="px-3 py-2 text-right font-medium">Avg PnL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono text-[11px] tabular-nums">
                {attribution.bySymbolSide.map((b) => (
                  <tr key={b.key} className="hover:bg-slate-900/60">
                    <td className="px-3 py-2 font-sans font-medium text-slate-200">{b.key}</td>
                    <td className="px-3 py-2 text-right text-slate-400">{b.count}</td>
                    <td className={`px-3 py-2 text-right font-semibold ${pnlTone(b.pnlUsd)}`}>
                      {formatUsd(b.pnlUsd, { signed: true })}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-200">
                      {formatPct(b.winRate * 100)}
                    </td>
                    <td className={`px-3 py-2 text-right ${pfTone(b.profitFactor)}`}>
                      {formatProfitFactor(b.profitFactor)}
                    </td>
                    <td className={`px-3 py-2 text-right ${pnlTone(b.avgPnlUsd)}`}>
                      {formatUsd(b.avgPnlUsd, { signed: true })}
                    </td>
                  </tr>
                ))}
                {attribution.bySymbolSide.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center font-sans text-slate-500">
                      No trades available for attribution.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Hold Duration Attribution */}
        <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
          <div className="mb-3 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-emerald-400" />
            <h3 className="text-xs font-semibold text-white">Hold Duration Attribution</h3>
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={attribution.byHoldDuration}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="key"
                  tick={{ fill: '#94a3b8', fontSize: 10 }}
                  axisLine={{ stroke: '#334155' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                  formatter={(value: number) => [formatUsd(value, { signed: true }), 'Net PnL']}
                />
                <ReferenceLine y={0} stroke="#475569" />
                <Bar dataKey="pnlUsd" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {attribution.byHoldDuration.map((bucket) => (
                    <Cell
                      key={bucket.key}
                      fill={bucket.pnlUsd >= 0 ? '#10b981' : '#f43f5e'}
                      fillOpacity={0.85}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 7 x 24 UTC Heatmap */}
      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-white">7 × 24 UTC Execution Heatmap</h3>
            <p className="text-[11px] text-slate-400">
              Hover any cell to inspect trade count, net PnL, and win rate by UTC weekday &amp; hour.
            </p>
          </div>
          <div className="min-h-[20px] rounded border border-slate-800 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-300 tabular-nums">
            {hoveredCell ? (
              <>
                <span className="text-white">
                  {WEEKDAYS[hoveredCell.weekday]} {String(hoveredCell.hour).padStart(2, '0')}:00 UTC
                </span>
                {' · '}
                {hoveredCell.count} trades{' · '}
                <span className={pnlTone(hoveredCell.pnlUsd)}>
                  {formatUsd(hoveredCell.pnlUsd, { signed: true })}
                </span>
                {' · WR '}
                {formatPct(hoveredCell.winRate * 100)}
              </>
            ) : (
              <span className="text-slate-500">Hover a cell for UTC slot details</span>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            {/* Hour axis */}
            <div className="mb-1 grid grid-cols-[44px_repeat(24,minmax(0,1fr))] gap-1">
              <div />
              {HOURS.map((h) => (
                <div
                  key={h}
                  className="text-center font-mono text-[9px] text-slate-500 tabular-nums"
                >
                  {h % 2 === 0 ? String(h).padStart(2, '0') : ''}
                </div>
              ))}
            </div>

            {/* Rows */}
            <div className="space-y-1">
              {WEEKDAYS.map((day, wIdx) => (
                <div
                  key={day}
                  className="grid grid-cols-[44px_repeat(24,minmax(0,1fr))] items-center gap-1"
                >
                  <div className="font-mono text-[10px] font-medium text-slate-400">{day}</div>
                  {HOURS.map((h) => {
                    const cell = cellMap.get(`${wIdx}-${h}`);
                    return (
                      <button
                        key={h}
                        type="button"
                        onMouseEnter={() =>
                          setHoveredCell(
                            cell ?? { weekday: wIdx, hour: h, count: 0, pnlUsd: 0, winRate: 0 },
                          )
                        }
                        onMouseLeave={() => setHoveredCell(null)}
                        onFocus={() =>
                          setHoveredCell(
                            cell ?? { weekday: wIdx, hour: h, count: 0, pnlUsd: 0, winRate: 0 },
                          )
                        }
                        style={cellStyle(cell)}
                        className="h-6 rounded-[4px] border border-slate-900/70 transition hover:scale-110 hover:border-white/60 focus:outline-none"
                        aria-label={`${day} ${h}:00 UTC`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Legend */}
            <div className="mt-3 flex items-center justify-end gap-3 text-[10px] text-slate-500">
              <span>Loss</span>
              <div className="flex items-center gap-1">
                <span className="h-3 w-3 rounded-sm bg-rose-500/80" />
                <span className="h-3 w-3 rounded-sm bg-rose-500/35" />
                <span className="h-3 w-3 rounded-sm bg-slate-800/70" />
                <span className="h-3 w-3 rounded-sm bg-emerald-500/35" />
                <span className="h-3 w-3 rounded-sm bg-emerald-500/80" />
              </div>
              <span>Profit</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <Layers className="h-4 w-4 text-emerald-400" />
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
          4. Attribution &amp; 7×24 UTC Time Heatmap
        </h2>
      </div>

      {isPro ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900">{content}</div>
      ) : (
        <ProGate
          title="Unlock Symbol × Side Attribution & UTC Heatmap"
          description="Discover your strongest contracts, optimal hold duration window, and best/worst UTC trading hours."
          onUnlock={onUnlock}
        >
          {content}
        </ProGate>
      )}
    </section>
  );
};
