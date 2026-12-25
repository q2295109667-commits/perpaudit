import React, { useRef, useState } from 'react';
import {
  Activity,
  FlaskConical,
  Gauge,
  ShieldCheck,
  TrendingDown,
  Upload,
} from 'lucide-react';
import { PRO_PRICE_LABEL } from './constants';

interface EmptyStateProps {
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
  onOpenLicense: () => void;
  isPro: boolean;
  errorMessage?: string | null;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  onFileSelected,
  onLoadSample,
  onOpenLicense,
  isPro,
  errorMessage,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col items-center py-10">
      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
        <ShieldCheck className="h-3.5 w-3.5" />
        100% Local-First · Zero Trade Data Leaves Your Browser
      </div>

      <h1 className="text-center text-3xl font-bold tracking-tight text-white sm:text-4xl">
        Audit Your Futures Edge Before Risking Capital
      </h1>
      <p className="mt-3 max-w-2xl text-center text-sm leading-relaxed text-slate-400">
        Drop any trade history CSV to run walk-forward overfitting detection, outlier &amp; slippage
        stress tests, Monte Carlo ruin simulation, and time-of-week attribution—completely offline.
      </p>

      {/* Drag-and-drop CSV zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') inputRef.current?.click();
        }}
        className={`mt-8 flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition ${
          dragging
            ? 'border-emerald-400 bg-emerald-500/10 shadow-lg shadow-emerald-500/10'
            : 'border-slate-700 bg-slate-900/60 hover:border-emerald-500/60 hover:bg-slate-900'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFileSelected(file);
            e.target.value = '';
          }}
        />
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700 bg-slate-950 text-emerald-400 shadow-inner">
          <Upload className="h-6 w-6" />
        </div>
        <div className="text-base font-semibold text-white">
          Drop trade history CSV here, or click to browse
        </div>
        <p className="mt-1.5 text-xs text-slate-400">
          Compatible with CSV exports from OKX · Binance · Bybit · Hyperliquid · TradingView · Generic CSV
        </p>
        {!isPro && (
          <p className="mt-2 rounded-md border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-400">
            Free tier: Generic &amp; TradingView exports up to 50 trades ·{' '}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenLicense();
              }}
              className="font-medium text-emerald-400 hover:underline"
            >
              Pro ({PRO_PRICE_LABEL}) unlocks unlimited + all exchanges
            </button>
          </p>
        )}
      </div>

      {errorMessage && (
        <div className="mt-4 w-full rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {errorMessage}
        </div>
      )}

      {/* Sample CTA */}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onLoadSample}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
        >
          <FlaskConical className="h-4 w-4" />
          Load Sample Dataset (120 Perp Trades)
        </button>
      </div>

      {/* 3-Pillar summary */}
      <div className="mt-12 grid w-full grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
            <Gauge className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-white">Overfitting Check</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Chronological In-Sample vs Out-of-Sample split with Profit Factor decay and a 0–100 Edge Drift risk score.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <TrendingDown className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-white">Slippage &amp; Outlier Stress</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Remove your Top 1 / 3 / 5 lucky trades and inject 0–20 bps extra friction per side to find your breakeven edge.
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400">
            <Activity className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-white">Monte Carlo Simulation</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Bootstrap &amp; sequence-shuffle simulations up to 5,000 runs with P5/P50/P95 bands, ruin odds, and 1/4 Kelly sizing.
          </p>
        </div>
      </div>
    </div>
  );
};
