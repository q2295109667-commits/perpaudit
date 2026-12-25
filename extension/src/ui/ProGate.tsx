import React from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { PRO_PRICE_LABEL } from './constants';

interface ProGateProps {
  title: string;
  description: string;
  onUnlock: () => void;
  children: React.ReactNode;
  compact?: boolean;
}

export const ProGate: React.FC<ProGateProps> = ({
  title,
  description,
  onUnlock,
  children,
  compact = false,
}) => (
  <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
    <div
      className="pointer-events-none select-none opacity-35 blur-[4px] saturate-50"
      aria-hidden="true"
    >
      {children}
    </div>
    <div className="absolute inset-0 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[1px]">
      <div
        className={`flex max-w-md flex-col items-center rounded-xl border border-emerald-500/30 bg-slate-900/95 text-center shadow-2xl shadow-black/60 ${
          compact ? 'px-5 py-4' : 'px-6 py-6'
        }`}
      >
        <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
          <Lock className="h-4 w-4" />
        </div>
        <h4 className="text-sm font-semibold text-slate-100">{title}</h4>
        <p className="mt-1 text-xs leading-relaxed text-slate-400">{description}</p>
        <button
          type="button"
          onClick={onUnlock}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-[0.99]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Unlock Pro — {PRO_PRICE_LABEL} Lifetime
        </button>
      </div>
    </div>
  </div>
);
